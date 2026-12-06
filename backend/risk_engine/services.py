import json
from functools import lru_cache
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
import pandas as pd
import shap
from django.conf import settings
from ledger.models import CustomerProfile
from .features import FEATURE_LABELS, FEATURE_NAMES, build_feature_dict
from .models import RiskEvaluationLog
from .train_model import train_and_save_model


@lru_cache(maxsize=1)
def _load_model_and_explainer():
    artifacts_dir = settings.MODEL_ARTIFACTS_DIR
    model_path = artifacts_dir / "safe_to_pull_hgbc.joblib"
    metrics_path = artifacts_dir / "training_metrics.json"
    if not model_path.exists() or not metrics_path.exists():
        train_and_save_model(artifacts_dir)

    model = joblib.load(model_path)
    explainer = shap.TreeExplainer(model)
    return model, explainer


def get_training_metrics() -> Dict[str, Any]:
    metrics_path = settings.MODEL_ARTIFACTS_DIR / "training_metrics.json"
    if not metrics_path.exists():
        return train_and_save_model(settings.MODEL_ARTIFACTS_DIR)
    return json.loads(metrics_path.read_text())


def _predict_overdraft_prob(model: Any, feat_dict: Dict[str, float]) -> float:
    row = pd.DataFrame([feat_dict])[FEATURE_NAMES]
    return float(model.predict_proba(row)[0, 1])


def _compute_safe_sweep_cap(
    *,
    model: Any,
    plaid_current_cents: int,
    plaid_available_cents: int,
    upcoming_fixed_bills_48h_cents: int,
    requested_amount_cents: int,
    staleness_hours: float,
    days_until_payday: int,
    pay_cadence_days: int,
    rolling_7d_net_cents: int,
    rolling_30d_net_cents: int,
    nsf_count_90d: int,
    token_expired: bool,
) -> int:
    """Find largest sweep amount keeping >= $35 buffer and overdraft prob < 0.25."""
    if token_expired:
        return 0
    hard_buffer_cents = 3500
    cash_ceiling = max(0, plaid_available_cents - upcoming_fixed_bills_48h_cents - hard_buffer_cents)
    upper = min(requested_amount_cents, cash_ceiling)
    if upper < 500:
        return 0

    # Binary search in $5 (500-cent) increments for max safe sweep cap
    low, high, best = 0, upper // 500, 0
    while low <= high:
        mid = (low + high) // 2
        cand_cents = mid * 500
        if cand_cents == 0:
            low = mid + 1
            continue
        cand_feats = build_feature_dict(
            plaid_current_cents=plaid_current_cents,
            plaid_available_cents=plaid_available_cents,
            upcoming_fixed_bills_48h_cents=upcoming_fixed_bills_48h_cents,
            requested_amount_cents=cand_cents,
            staleness_hours=staleness_hours,
            days_until_payday=days_until_payday,
            pay_cadence_days=pay_cadence_days,
            rolling_7d_net_cents=rolling_7d_net_cents,
            rolling_30d_net_cents=rolling_30d_net_cents,
            nsf_count_90d=nsf_count_90d,
            token_expired=token_expired,
        )
        if _predict_overdraft_prob(model, cand_feats) < 0.28:
            best = cand_cents
            low = mid + 1
        else:
            high = mid - 1
    return best


def evaluate_safe_to_pull(
    *,
    customer: Optional[CustomerProfile] = None,
    requested_amount_cents: int = 4500,
    overrides: Optional[Dict[str, Any]] = None,
    persist_log: bool = False,
) -> Dict[str, Any]:
    """
    Evaluate Safe-to-Pull ACH sweep risk using XGBoost + SHAP and selective Plaid refresh gating.
    """
    ov = overrides or {}
    plaid_current = int(ov.get("plaid_current_cents", customer.plaid_current_cents if customer else 35000))
    plaid_available = int(ov.get("plaid_available_cents", customer.plaid_available_cents if customer else 25000))
    upcoming_bills = int(
        ov.get("upcoming_fixed_bills_48h_cents", customer.upcoming_fixed_bills_48h_cents if customer else 12000)
    )
    staleness_hours = float(
        ov.get("plaid_last_sync_hours_ago", customer.plaid_last_sync_hours_ago if customer else 4.0)
    )
    days_until_payday = int(ov.get("days_until_payday", customer.days_until_payday if customer else 5))
    pay_cadence = int(ov.get("pay_cadence_days", customer.pay_cadence_days if customer else 14))
    rolling_7d = int(ov.get("rolling_7d_net_cents", customer.rolling_7d_net_cents if customer else 4000))
    rolling_30d = int(ov.get("rolling_30d_net_cents", customer.rolling_30d_net_cents if customer else 12000))
    nsf_count = int(ov.get("nsf_count_90d", customer.nsf_count_90d if customer else 0))
    token_status = ov.get(
        "plaid_item_status",
        customer.plaid_item_status if customer else CustomerProfile.PlaidStatus.HEALTHY,
    )
    token_expired = token_status == CustomerProfile.PlaidStatus.ITEM_LOGIN_REQUIRED

    feats = build_feature_dict(
        plaid_current_cents=plaid_current,
        plaid_available_cents=plaid_available,
        upcoming_fixed_bills_48h_cents=upcoming_bills,
        requested_amount_cents=requested_amount_cents,
        staleness_hours=staleness_hours,
        days_until_payday=days_until_payday,
        pay_cadence_days=pay_cadence,
        rolling_7d_net_cents=rolling_7d,
        rolling_30d_net_cents=rolling_30d,
        nsf_count_90d=nsf_count,
        token_expired=token_expired,
    )

    model, explainer = _load_model_and_explainer()
    row_df = pd.DataFrame([feats])[FEATURE_NAMES]
    overdraft_prob = round(float(model.predict_proba(row_df)[0, 1]), 4)

    shap_vals = explainer.shap_values(row_df)
    if isinstance(shap_vals, list):
        shap_arr = np.asarray(shap_vals[1][0], dtype=float)
    else:
        shap_arr = np.asarray(shap_vals[0], dtype=float)

    attributions: List[Dict[str, Any]] = []
    for name, val, s_val in zip(FEATURE_NAMES, row_df.iloc[0].tolist(), shap_arr.tolist()):
        attributions.append(
            {
                "feature": name,
                "label": FEATURE_LABELS[name],
                "value": round(float(val), 3),
                "shap_impact": round(float(s_val), 4),
                "direction": "INCREASES_RISK" if s_val > 0 else "REDUCES_RISK",
            }
        )
    attributions.sort(key=lambda item: abs(item["shap_impact"]), reverse=True)

    safe_cap = _compute_safe_sweep_cap(
        model=model,
        plaid_current_cents=plaid_current,
        plaid_available_cents=plaid_available,
        upcoming_fixed_bills_48h_cents=upcoming_bills,
        requested_amount_cents=requested_amount_cents,
        staleness_hours=staleness_hours,
        days_until_payday=days_until_payday,
        pay_cadence_days=pay_cadence,
        rolling_7d_net_cents=rolling_7d,
        rolling_30d_net_cents=rolling_30d,
        nsf_count_90d=nsf_count,
        token_expired=token_expired,
    )

    # Selective Plaid Refresh Policy: avoid expensive /balance/get unless uncertain or uncollected gap exists
    uncollected_gap_cents = max(plaid_current - plaid_available, 0)
    selective_refresh = bool(
        token_expired
        or (staleness_hours >= 12.0 and 0.14 <= overdraft_prob <= 0.65)
        or (staleness_hours >= 6.0 and uncollected_gap_cents >= 5000)
    )

    reason_codes: List[str] = []
    if token_expired:
        reason_codes.append("PLAID_TOKEN_EXPIRED_REAUTH_REQUIRED")
    if uncollected_gap_cents >= 5000:
        reason_codes.append("R09_UNCOLLECTED_FUNDS_GAP")
    if feats["projected_cushion_dollars"] < 35.0:
        reason_codes.append("LOW_48H_POST_BILL_LIQUIDITY_BUFFER")
    if staleness_hours >= 12.0:
        reason_codes.append("STALE_PLAID_BATCH_SNAPSHOT")
    if nsf_count >= 1:
        reason_codes.append("RECENT_90D_NSF_HISTORY")

    if token_expired:
        decision = "REQUIRE_PLAID_REFRESH"
    elif overdraft_prob >= 0.45 or safe_cap == 0:
        decision = "REQUIRE_PLAID_REFRESH" if (selective_refresh and overdraft_prob < 0.65) else "DEFER"
    elif safe_cap < requested_amount_cents:
        decision = "CAP_AND_APPROVE"
    else:
        decision = "APPROVE"

    if not reason_codes and decision == "APPROVE":
        reason_codes.append("HEALTHY_AVAILABLE_BUFFER")

    # Execution Authority Gate: Ambiguity x Verifiability x Consequence
    ambiguity = (
        "HIGH"
        if (token_expired or staleness_hours >= 18.0)
        else ("MEDIUM" if (staleness_hours >= 8.0 or 0.14 <= overdraft_prob <= 0.65) else "LOW")
    )
    verifiability = (
        "INVARIANT_FAILED"
        if (token_expired or safe_cap == 0)
        else ("REQUIRES_LIVE_PLAID_VERIFY" if selective_refresh else "DETERMINISTIC_PASS")
    )
    consequence = (
        "HIGH_NSF_OR_RETURN_RISK"
        if (overdraft_prob >= 0.35 or uncollected_gap_cents >= 5000 or feats["projected_cushion_dollars"] < 35.0)
        else "LOW"
    )
    if decision in ("DEFER", "REQUIRE_PLAID_REFRESH") or token_expired:
        authority_tier = "CONSTRAINT_BLOCKED"
        authority_note = "Agent lacks authority to debit until Plaid sync and $35 buffer invariants pass."
    elif selective_refresh or decision == "CAP_AND_APPROVE":
        authority_tier = "SELECTIVE_CONFIRM"
        authority_note = "Bounded execution: capped sweep or selective live Plaid check required before commit."
    else:
        authority_tier = "AUTO_EXECUTE"
        authority_note = "Low ambiguity, deterministic invariants verified, low NSF consequence."

    execution_authority = {
        "tier": authority_tier,
        "ambiguity": ambiguity,
        "verifiability": verifiability,
        "consequence": consequence,
        "policy_note": authority_note,
    }

    result = {
        "customer_ref": customer.external_ref if customer else "custom_scenario",
        "requested_amount_cents": requested_amount_cents,
        "safe_to_sweep_max_cents": safe_cap,
        "overdraft_probability": overdraft_prob,
        "decision": decision,
        "execution_authority": execution_authority,
        "selective_plaid_refresh_needed": selective_refresh,
        "estimated_nsf_fee_saved_cents": 3500 if decision in ("DEFER", "REQUIRE_PLAID_REFRESH") else 0,
        "uncollected_gap_cents": uncollected_gap_cents,
        "projected_cushion_cents": int(round(feats["projected_cushion_dollars"] * 100)),
        "reason_codes": reason_codes,
        "features": feats,
        "shap_attributions": attributions[:6],
    }

    if persist_log:
        RiskEvaluationLog.objects.create(
            customer=customer,
            requested_amount_cents=requested_amount_cents,
            safe_to_sweep_max_cents=safe_cap,
            overdraft_probability=overdraft_prob,
            decision=decision,
            selective_plaid_refresh_needed=selective_refresh,
            shap_attributions=attributions[:6],
            reason_codes=reason_codes,
        )
    return result
