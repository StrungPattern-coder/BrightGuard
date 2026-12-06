from typing import Dict, List

FEATURE_NAMES: List[str] = [
    "available_to_requested_ratio",
    "current_available_gap_dollars",
    "projected_cushion_dollars",
    "staleness_hours",
    "days_until_payday",
    "pay_cadence_days",
    "rolling_7d_net_dollars",
    "rolling_30d_net_dollars",
    "nsf_count_90d",
    "token_expired_flag",
]

FEATURE_LABELS: Dict[str, str] = {
    "available_to_requested_ratio": "Plaid Available Balance / Sweep Ratio",
    "current_available_gap_dollars": "Uncollected Funds Gap (Current - Available)",
    "projected_cushion_dollars": "48h Post-Bills & Sweep Cushion ($)",
    "staleness_hours": "Hours Since Last Plaid Balance Sync",
    "days_until_payday": "Days Until Next Direct Deposit",
    "pay_cadence_days": "Payday Cycle Length (Days)",
    "rolling_7d_net_dollars": "7-Day Rolling Net Cash Flow ($)",
    "rolling_30d_net_dollars": "30-Day Rolling Net Cash Flow ($)",
    "nsf_count_90d": "NSF / Overdraft Events (Last 90d)",
    "token_expired_flag": "Plaid OAuth Token Expired (ITEM_LOGIN_REQUIRED)",
}


def build_feature_dict(
    *,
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
) -> Dict[str, float]:
    """Compute cash-flow underwriting features from banking telemetry."""
    req = max(float(requested_amount_cents), 100.0)
    avail = float(plaid_available_cents)
    curr = float(plaid_current_cents)
    bills = float(upcoming_fixed_bills_48h_cents)

    return {
        "available_to_requested_ratio": round(min(max(avail / req, -5.0), 25.0), 4),
        "current_available_gap_dollars": round(max(curr - avail, 0.0) / 100.0, 2),
        "projected_cushion_dollars": round((avail - bills - req) / 100.0, 2),
        "staleness_hours": round(max(float(staleness_hours), 0.0), 2),
        "days_until_payday": float(max(days_until_payday, 0)),
        "pay_cadence_days": float(max(pay_cadence_days, 7)),
        "rolling_7d_net_dollars": round(float(rolling_7d_net_cents) / 100.0, 2),
        "rolling_30d_net_dollars": round(float(rolling_30d_net_cents) / 100.0, 2),
        "nsf_count_90d": float(max(nsf_count_90d, 0)),
        "token_expired_flag": 1.0 if token_expired else 0.0,
    }
