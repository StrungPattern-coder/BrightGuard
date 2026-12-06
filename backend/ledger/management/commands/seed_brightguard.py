from django.core.management.base import BaseCommand
from django.db import transaction
from ledger.models import CustomerProfile, LedgerAccount
from ledger.services import post_double_entry


DEMO_PERSONAS = [
    {
        "external_ref": "maya_paycheck",
        "full_name": "Maya Chen",
        "persona_tagline": "Paycheck-to-Paycheck RN • Stale Plaid + Pending Rent Trap (R01 Risk)",
        "monthly_income_cents": 440000,
        "pay_cadence_days": 14,
        "days_until_payday": 6,
        "plaid_item_status": CustomerProfile.PlaidStatus.HEALTHY,
        "plaid_last_sync_hours_ago": 22.0,
        "plaid_current_cents": 19500,
        "plaid_available_cents": 16500,
        "pending_outflows_cents": 3000,
        "upcoming_fixed_bills_48h_cents": 14000,
        "rolling_7d_net_cents": -8500,
        "rolling_30d_net_cents": 4200,
        "nsf_count_90d": 1,
        "credit_score_est": 635,
        "monthly_debt_payments_cents": 168000,
        "card_balances_json": [
            {"name": "Chase Freedom", "balance_cents": 340000, "apr_pct": 26.99},
            {"name": "Capital One Quicksilver", "balance_cents": 195000, "apr_pct": 28.49},
        ],
        "initial_stash_cents": 18500,
    },
    {
        "external_ref": "carlos_r09_gig",
        "full_name": "Carlos Rivera",
        "persona_tagline": "Gig Courier • Uncollected Check Hold (R09 Trap: Current $480 vs Avail $65)",
        "monthly_income_cents": 360000,
        "pay_cadence_days": 7,
        "days_until_payday": 4,
        "plaid_item_status": CustomerProfile.PlaidStatus.HEALTHY,
        "plaid_last_sync_hours_ago": 14.5,
        "plaid_current_cents": 48000,
        "plaid_available_cents": 6500,
        "pending_outflows_cents": 41500,
        "upcoming_fixed_bills_48h_cents": 4500,
        "rolling_7d_net_cents": -4200,
        "rolling_30d_net_cents": -1500,
        "nsf_count_90d": 2,
        "credit_score_est": 592,
        "monthly_debt_payments_cents": 175000,
        "card_balances_json": [
            {"name": "Discover It", "balance_cents": 260000, "apr_pct": 27.99},
        ],
        "initial_stash_cents": 9500,
    },
    {
        "external_ref": "elena_token_expired",
        "full_name": "Elena Brooks",
        "persona_tagline": "Retail Supervisor • Expired Plaid Token (ITEM_LOGIN_REQUIRED)",
        "monthly_income_cents": 395000,
        "pay_cadence_days": 14,
        "days_until_payday": 3,
        "plaid_item_status": CustomerProfile.PlaidStatus.ITEM_LOGIN_REQUIRED,
        "plaid_last_sync_hours_ago": 41.0,
        "plaid_current_cents": 42000,
        "plaid_available_cents": 39000,
        "pending_outflows_cents": 3000,
        "upcoming_fixed_bills_48h_cents": 9000,
        "rolling_7d_net_cents": 6500,
        "rolling_30d_net_cents": 19000,
        "nsf_count_90d": 0,
        "credit_score_est": 668,
        "monthly_debt_payments_cents": 115000,
        "card_balances_json": [
            {"name": "Citi Double Cash", "balance_cents": 420000, "apr_pct": 25.49},
            {"name": "Amex Everyday", "balance_cents": 210000, "apr_pct": 23.99},
        ],
        "initial_stash_cents": 32000,
    },
    {
        "external_ref": "priya_near_prime",
        "full_name": "Priya Nair",
        "persona_tagline": "Near-Prime Healthcare Tech • Healthy Cushion + High-APR Refinance Candidate",
        "monthly_income_cents": 610000,
        "pay_cadence_days": 14,
        "days_until_payday": 2,
        "plaid_item_status": CustomerProfile.PlaidStatus.HEALTHY,
        "plaid_last_sync_hours_ago": 1.5,
        "plaid_current_cents": 128000,
        "plaid_available_cents": 124000,
        "pending_outflows_cents": 4000,
        "upcoming_fixed_bills_48h_cents": 15000,
        "rolling_7d_net_cents": 24000,
        "rolling_30d_net_cents": 78000,
        "nsf_count_90d": 0,
        "credit_score_est": 708,
        "monthly_debt_payments_cents": 140000,
        "card_balances_json": [
            {"name": "Chase Sapphire", "balance_cents": 580000, "apr_pct": 27.49},
            {"name": "Wells Fargo Active", "balance_cents": 240000, "apr_pct": 25.24},
        ],
        "initial_stash_cents": 64000,
    },
]


class Command(BaseCommand):
    help = "Seed BrightGuard demo U.S. consumer personas and double-entry ledger accounts."

    def handle(self, *args, **options):
        with transaction.atomic():
            LedgerAccount.objects.get_or_create(
                customer=None,
                account_type=LedgerAccount.AccountType.SYSTEM_CLEARING,
                defaults={"name": "Bright System Clearing Pool", "allow_negative": True},
            )

            created_count = 0
            for item in DEMO_PERSONAS:
                data = dict(item)
                initial_stash = data.pop("initial_stash_cents")
                customer, created = CustomerProfile.objects.update_or_create(
                    external_ref=data["external_ref"],
                    defaults=data,
                )
                checking, _ = LedgerAccount.objects.get_or_create(
                    customer=customer,
                    account_type=LedgerAccount.AccountType.EXTERNAL_CHECKING,
                    defaults={"name": f"{customer.full_name} Checking Rail", "allow_negative": True},
                )
                stash, _ = LedgerAccount.objects.get_or_create(
                    customer=customer,
                    account_type=LedgerAccount.AccountType.BRIGHT_STASH,
                    defaults={"name": f"{customer.full_name} Bright Stash", "allow_negative": False},
                )
                LedgerAccount.objects.get_or_create(
                    customer=customer,
                    account_type=LedgerAccount.AccountType.BRIGHT_BUILDER,
                    defaults={"name": f"{customer.full_name} Bright Builder Line", "allow_negative": False},
                )
                if created and initial_stash > 0:
                    post_double_entry(
                        idempotency_key=f"seed-init-{customer.external_ref}",
                        source_account=checking,
                        dest_account=stash,
                        amount_cents=initial_stash,
                        reference_type="SEED_OPENING_BALANCE",
                        description=f"Initial Bright Stash balance for {customer.full_name}",
                    )
                    created_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {len(DEMO_PERSONAS)} BrightGuard personas ({created_count} newly initialized)."
            )
        )
