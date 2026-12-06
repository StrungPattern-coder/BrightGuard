from typing import Any, Dict, List


LIVE_SITE_AUDIT_FINDINGS: List[Dict[str, str]] = [
    {
        "id": "CALC-001",
        "severity": "HIGH",
        "surface": "www.brightmoney.co/calculators/loan-repayment-calculator (calculator_logic.js)",
        "title": "0% APR Divide-by-Zero Returns $0 Monthly EMI",
        "observed_behavior": (
            "When rateValue === 0 and loanAmountValue > 0, e = 0 produces 0/0 = NaN, "
            "which coerces via `|| 0` to $0 Monthly EMI and $0 Total Repayment instead of principal / months."
        ),
        "business_impact": "Misleading math on a site whose own Bright Builder product advertises 0% APR.",
    },
    {
        "id": "CALC-002",
        "severity": "MEDIUM",
        "surface": "static-assets.brightmoney.co/calculator_logic.js",
        "title": "Input Step Overwrite + Pre-Hydration Typo",
        "observed_behavior": (
            "`p.step = n.step = m.step = 1;` overwrites interest rate `n.step` (set to 0.1) back to 1; "
            "pre-hydration HTML shows 'Principle Amount' typo and $500 + $1,300 != $6,300; v10.js loaded twice."
        ),
        "business_impact": "Degrades decimal APR slider precision and calculator trust.",
    },
    {
        "id": "WEB-001",
        "severity": "HIGH",
        "surface": "www.brightmoney.co (Published Nov 27, 2026)",
        "title": "Homepage Title 'Al Loan Asst' Typo & Leaked Staging Comment in Live DOM",
        "observed_behavior": (
            "<title>, og:title, and twitter:title render 'Bright Money - Al Loan Asst > Credit & Loans' "
            "('Al' with lowercase L). An unclosed <head> Webflow staging note leaks developer AMP instructions "
            "and stray '-->' into visible header DOM across homepage, /product/bill-saver, /product/bright-builder, and /pricing."
        ),
        "business_impact": "Impairs SEO snippets, social previews, and consumer trust on landing pages.",
    },
    {
        "id": "DOC-001",
        "severity": "MEDIUM",
        "surface": "www.brightmoney.co/pricing vs /help/bright-membership & /product/bright-builder",
        "title": "Cross-Page Pricing Tier & Bureau Reporting Drift",
        "observed_behavior": (
            "/pricing advertises 3 tiers (Basic $0, Starter $5/mo, Premium $14–$97/yr), while /help/bright-membership "
            "still states 'two variants - Basic and Premium'. /product/bright-builder lists Equifax, Experian, and "
            "TransUnion ($50 deposit), while /help/bright-builders-about-and-benefits cites Equifax & TransUnion."
        ),
        "business_impact": "Causes support friction and avoidable billing/cancellation disputes on BBB & Play Store.",
    },
]


def compute_amortization_exact(
    *,
    principal_dollars: float,
    annual_rate_pct: float,
    tenure_years: float,
) -> Dict[str, Any]:
    """
    Exact loan amortization fixing the 0% APR divide-by-zero bug in Bright's calculator_logic.js.
    Also computes what Bright's live JS outputs so the regression is provable side-by-side.
    """
    n_months = max(int(round(tenure_years * 12)), 0)
    if principal_dollars <= 0 or n_months == 0:
        return {
            "principal_dollars": round(principal_dollars, 2),
            "annual_rate_pct": round(annual_rate_pct, 2),
            "tenure_months": n_months,
            "monthly_emi_dollars": 0.0,
            "total_repayment_dollars": 0.0,
            "total_interest_dollars": 0.0,
            "bright_live_js_monthly_emi_dollars": 0.0,
            "live_js_bug_detected": False,
        }

    r_monthly = (annual_rate_pct / 12.0) / 100.0
    if r_monthly == 0.0:
        exact_emi = principal_dollars / n_months
        total_repayment = principal_dollars
        total_interest = 0.0
        # Bright's live JS does `(P * 0 * 1) / (1 - 1) || 0` -> 0!
        live_js_emi = 0.0
        bug_detected = True
    else:
        factor = (1.0 + r_monthly) ** n_months
        exact_emi = principal_dollars * r_monthly * factor / (factor - 1.0)
        total_repayment = exact_emi * n_months
        total_interest = max(total_repayment - principal_dollars, 0.0)
        live_js_emi = round(exact_emi)
        bug_detected = False

    return {
        "principal_dollars": round(principal_dollars, 2),
        "annual_rate_pct": round(annual_rate_pct, 2),
        "tenure_months": n_months,
        "monthly_emi_dollars": round(exact_emi, 2),
        "total_repayment_dollars": round(total_repayment, 2),
        "total_interest_dollars": round(total_interest, 2),
        "bright_live_js_monthly_emi_dollars": float(live_js_emi),
        "live_js_bug_detected": bug_detected,
    }


def evaluate_bright_builder_guardrail(
    *,
    credit_limit_cents: int = 5000,
    current_balance_cents: int = 1800,
    pending_draws_cents: int = 0,
    days_to_statement_close: int = 3,
    ach_settlement_days: int = 2,
    target_utilization_pct: float = 9.0,
) -> Dict[str, Any]:
    """
    Metro 2 Statement-Close Pre-Pay Guardrail for Bright Builder secured revolving lines.
    Prevents 10%/30%/50% utilization cliffs on small ($50-$200) credit limits from triggering FICO drops.
    """
    limit_safe = max(credit_limit_cents, 100)
    projected_balance_cents = current_balance_cents + pending_draws_cents
    unprotected_util_pct = round((projected_balance_cents / limit_safe) * 100.0, 1)

    target_cap_cents = int((target_utilization_pct / 100.0) * limit_safe)
    required_prepay_cents = max(0, projected_balance_cents - target_cap_cents)
    post_guard_balance_cents = max(0, projected_balance_cents - required_prepay_cents)
    guarded_util_pct = round((post_guard_balance_cents / limit_safe) * 100.0, 1)

    if unprotected_util_pct >= 50.0:
        est_fico_drop_range = "45–75 pts"
        cliff_crossed = "50%+ High-Utilization Cliff"
    elif unprotected_util_pct >= 30.0:
        est_fico_drop_range = "25–45 pts"
        cliff_crossed = "30%+ Utilization Cliff"
    elif unprotected_util_pct >= 10.0:
        est_fico_drop_range = "10–20 pts"
        cliff_crossed = "10%+ Utilization Tier"
    else:
        est_fico_drop_range = "0 pts (Optimal)"
        cliff_crossed = "None (<10% Optimal Band)"

    days_left_for_ach = days_to_statement_close - ach_settlement_days
    if required_prepay_cents == 0:
        status = "SAFE_UNDER_TARGET"
        action = "No pre-pay needed. Tradeline stays inside <9% Metro 2 optimal utilization band."
    elif days_left_for_ach <= 0:
        status = "DRAW_BLOCKED_INSIDE_T2_WINDOW"
        action = (
            f"Block new draws & trigger Same-Day ACH pre-pay of ${required_prepay_cents / 100:.2f} "
            f"immediately (only {days_to_statement_close}d to Metro 2 close vs T+{ach_settlement_days}d ACH lag)."
        )
    else:
        status = "AUTO_PREPAY_SCHEDULED"
        action = (
            f"Schedule ${required_prepay_cents / 100:.2f} ACH pre-pay in {days_left_for_ach} day(s) "
            f"so settlement clears prior to Metro 2 statement close."
        )

    return {
        "credit_limit_cents": limit_safe,
        "projected_balance_cents": projected_balance_cents,
        "unprotected_utilization_pct": unprotected_util_pct,
        "guarded_utilization_pct": guarded_util_pct,
        "target_cap_cents": target_cap_cents,
        "required_prepay_cents": required_prepay_cents,
        "days_to_statement_close": days_to_statement_close,
        "ach_settlement_days": ach_settlement_days,
        "cliff_crossed_without_guard": cliff_crossed,
        "estimated_fico_drop_prevented": est_fico_drop_range,
        "guardrail_status": status,
        "recommended_action": action,
    }


def evaluate_loan_prequal(
    *,
    monthly_income_cents: int,
    monthly_debt_payments_cents: int,
    rolling_30d_net_cents: int,
    nsf_count_90d: int,
    credit_score_est: int,
    cards: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Cash-flow underwriting & APR-arbitrage pre-qualification across Bright's marketplace ladder.
    Prevents partner rejection shock by gating on DTI, 90-day NSF count, and net interest saved.
    """
    income = max(monthly_income_cents, 10000)
    dti_pct = round((monthly_debt_payments_cents / income) * 100.0, 1)
    total_card_debt_cents = sum(int(c.get("balance_cents", 0)) for c in cards)
    if total_card_debt_cents > 0:
        weighted_apr = sum(
            int(c.get("balance_cents", 0)) * float(c.get("apr_pct", 24.0)) for c in cards
        ) / total_card_debt_cents
    else:
        weighted_apr = 24.9

    # Baseline 24-month card interest cost at weighted APR
    baseline_amort = compute_amortization_exact(
        principal_dollars=total_card_debt_cents / 100.0,
        annual_rate_pct=weighted_apr,
        tenure_years=2.0,
    )

    # Cash-flow underwriting approval score
    base_logit = (
        -1.2
        + 0.012 * (credit_score_est - 620)
        - 0.065 * max(dti_pct - 32.0, 0.0)
        - 0.85 * nsf_count_90d
        + 0.002 * (rolling_30d_net_cents / 100.0)
    )
    import math

    installment_approval_prob = round(1.0 / (1.0 + math.exp(-base_logit)), 3)

    # Candidate partner APR based on credit + cash-flow quality
    est_partner_apr = round(
        max(10.9, min(29.9, 26.5 - 0.045 * (credit_score_est - 600) + 1.8 * nsf_count_90d)),
        2,
    )
    origination_fee_pct = 3.0 if credit_score_est < 670 else 1.5
    loan_principal_dollars = min(max(total_card_debt_cents / 100.0, 1000.0), 10000.0)

    partner_amort = compute_amortization_exact(
        principal_dollars=loan_principal_dollars,
        annual_rate_pct=est_partner_apr,
        tenure_years=2.0,
    )
    origination_fee_dollars = round(loan_principal_dollars * (origination_fee_pct / 100.0), 2)
    net_interest_savings_dollars = round(
        baseline_amort["total_interest_dollars"]
        - partner_amort["total_interest_dollars"]
        - origination_fee_dollars,
        2,
    )

    # Decision routing: prevent showing deceptive offers that lead to partner rejection
    if installment_approval_prob >= 0.62 and net_interest_savings_dollars > 120.0 and total_card_debt_cents >= 100000:
        recommended_route = "PARTNER_CONSOLIDATION_LOAN"
        route_reason = (
            f"Pre-qualified ({int(installment_approval_prob * 100)}% odds) with "
            f"${net_interest_savings_dollars:,.2f} net 24-mo savings after {origination_fee_pct}% fee."
        )
    elif nsf_count_90d >= 2 or credit_score_est < 610 or dti_pct > 45.0:
        recommended_route = "BRIGHT_BUILDER_FIRST"
        route_reason = (
            "Blocked high-rejection partner loan handoff (elevated DTI/NSF risk). "
            "Route to Bright Builder (<9% Metro 2 guard) + MoneyScience Avalanche for 90 days first."
        )
    else:
        recommended_route = "CASH_ADVANCE_OR_AVALANCHE"
        route_reason = (
            "Consolidation APR spread is too narrow after origination fees; "
            "keep on MoneyScience Avalanche + optional small liquidity buffer."
        )

    return {
        "dti_pct": dti_pct,
        "total_card_debt_cents": total_card_debt_cents,
        "weighted_card_apr_pct": round(weighted_apr, 2),
        "installment_approval_probability": installment_approval_prob,
        "estimated_partner_apr_pct": est_partner_apr,
        "origination_fee_pct": origination_fee_pct,
        "origination_fee_dollars": origination_fee_dollars,
        "baseline_card_interest_24m_dollars": baseline_amort["total_interest_dollars"],
        "partner_loan_interest_24m_dollars": partner_amort["total_interest_dollars"],
        "net_savings_24m_dollars": net_interest_savings_dollars,
        "recommended_route": recommended_route,
        "route_reason": route_reason,
        "offer_ladder": [
            {
                "product": "Partner Consolidation Loan (AmONE / Network)",
                "eligible_for_handoff": recommended_route == "PARTNER_CONSOLIDATION_LOAN",
                "approval_odds_pct": round(installment_approval_prob * 100, 1),
                "est_apr_pct": est_partner_apr,
                "net_24m_savings_dollars": net_interest_savings_dollars,
            },
            {
                "product": "Bright Builder (0% APR Secured Line + Metro 2 Guard)",
                "eligible_for_handoff": True,
                "approval_odds_pct": 99.0,
                "est_apr_pct": 0.0,
                "net_24m_savings_dollars": 0.0,
            },
            {
                "product": "Partner Cash Advance Buffer (Up to $750)",
                "eligible_for_handoff": nsf_count_90d <= 2 and rolling_30d_net_cents > -10000,
                "approval_odds_pct": round(max(15.0, min(88.0, 78.0 - 18.0 * nsf_count_90d)), 1),
                "est_apr_pct": 0.0,
                "net_24m_savings_dollars": 0.0,
            },
        ],
    }
