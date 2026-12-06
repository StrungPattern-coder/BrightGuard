import uuid
from django.db import models


class CustomerProfile(models.Model):
    """Represents a U.S. consumer profile aggregated via Plaid."""

    class PlaidStatus(models.TextChoices):
        HEALTHY = "HEALTHY", "Healthy"
        ITEM_LOGIN_REQUIRED = "ITEM_LOGIN_REQUIRED", "Item Login Required"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    external_ref = models.SlugField(max_length=64, unique=True)
    full_name = models.CharField(max_length=120)
    persona_tagline = models.CharField(max_length=200, blank=True)
    monthly_income_cents = models.PositiveBigIntegerField()
    pay_cadence_days = models.PositiveIntegerField(default=14)
    days_until_payday = models.PositiveIntegerField(default=5)
    plaid_item_status = models.CharField(
        max_length=32,
        choices=PlaidStatus.choices,
        default=PlaidStatus.HEALTHY,
    )
    plaid_last_sync_hours_ago = models.FloatField(default=2.0)
    plaid_current_cents = models.BigIntegerField()
    plaid_available_cents = models.BigIntegerField()
    pending_outflows_cents = models.PositiveBigIntegerField(default=0)
    upcoming_fixed_bills_48h_cents = models.PositiveBigIntegerField(default=0)
    rolling_7d_net_cents = models.BigIntegerField(default=0)
    rolling_30d_net_cents = models.BigIntegerField(default=0)
    nsf_count_90d = models.PositiveIntegerField(default=0)
    credit_score_est = models.PositiveIntegerField(default=640)
    monthly_debt_payments_cents = models.PositiveBigIntegerField(default=0)
    card_balances_json = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["external_ref"]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.external_ref})"


class LedgerAccount(models.Model):
    """Metadata for a double-entry ledger account; balance is always derived."""

    class AccountType(models.TextChoices):
        EXTERNAL_CHECKING = "EXTERNAL_CHECKING", "External Checking Rail"
        BRIGHT_STASH = "BRIGHT_STASH", "Bright Stash"
        BRIGHT_BUILDER = "BRIGHT_BUILDER", "Bright Builder"
        PARTNER_SETTLEMENT = "PARTNER_SETTLEMENT", "Partner Settlement"
        SYSTEM_CLEARING = "SYSTEM_CLEARING", "System Clearing"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(
        CustomerProfile,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="ledger_accounts",
    )
    name = models.CharField(max_length=120)
    account_type = models.CharField(max_length=32, choices=AccountType.choices)
    allow_negative = models.BooleanField(default=False)
    currency = models.CharField(max_length=3, default="USD")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"{self.name} [{self.account_type}]"


class IdempotencyKey(models.Model):
    """Edge idempotency lock preventing duplicate money movement on retries."""

    class Status(models.TextChoices):
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    key = models.CharField(max_length=128, primary_key=True)
    endpoint = models.CharField(max_length=120)
    request_hash = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PROCESSING)
    status_code = models.PositiveIntegerField(default=200)
    response_payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class JournalEntry(models.Model):
    """Immutable header grouping balanced DEBIT/CREDIT postings."""

    class Status(models.TextChoices):
        POSTED = "POSTED", "Posted"
        REVERSED = "REVERSED", "Reversed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    idempotency_key = models.CharField(max_length=128, db_index=True)
    reference_type = models.CharField(max_length=64)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.POSTED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class LedgerPosting(models.Model):
    """Immutable double-entry posting line (CREDIT increases wallet, DEBIT decreases)."""

    class Direction(models.TextChoices):
        DEBIT = "DEBIT", "Debit"
        CREDIT = "CREDIT", "Credit"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    journal = models.ForeignKey(JournalEntry, on_delete=models.CASCADE, related_name="postings")
    account = models.ForeignKey(LedgerAccount, on_delete=models.PROTECT, related_name="postings")
    direction = models.CharField(max_length=6, choices=Direction.choices)
    amount_cents = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["account", "direction"]),
        ]
        ordering = ["created_at"]


class AchTransfer(models.Model):
    """Explicit NACHA/ACH transfer state machine with return-code and guardrail audit."""

    class State(models.TextChoices):
        INTENT_CREATED = "INTENT_CREATED", "Intent Created"
        RISK_CHECKED = "RISK_CHECKED", "Risk Checked"
        DEFERRED_LOW_LIQUIDITY = "DEFERRED_LOW_LIQUIDITY", "Deferred (Low Liquidity)"
        REFRESH_REQUIRED = "REFRESH_REQUIRED", "Plaid Refresh Required"
        ACH_SUBMITTED = "ACH_SUBMITTED", "ACH Submitted"
        PENDING_EXTERNAL_CONFIRMATION = (
            "PENDING_EXTERNAL_CONFIRMATION",
            "Pending External Confirmation",
        )
        SETTLED = "SETTLED", "Settled"
        RETURNED_R01 = "RETURNED_R01", "Returned R01 (Insufficient Funds)"
        RETURNED_R09 = "RETURNED_R09", "Returned R09 (Uncollected Funds)"
        PAUSED_TOKEN_EXPIRED = "PAUSED_TOKEN_EXPIRED", "Paused (Plaid Token Expired)"
        REVERSED = "REVERSED", "Reversed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(CustomerProfile, on_delete=models.CASCADE, related_name="ach_transfers")
    source_account = models.ForeignKey(
        LedgerAccount, on_delete=models.PROTECT, related_name="outgoing_transfers"
    )
    dest_account = models.ForeignKey(
        LedgerAccount, on_delete=models.PROTECT, related_name="incoming_transfers"
    )
    requested_amount_cents = models.PositiveBigIntegerField()
    approved_amount_cents = models.PositiveBigIntegerField(default=0)
    idempotency_key = models.CharField(max_length=128, unique=True)
    state = models.CharField(max_length=36, choices=State.choices, default=State.INTENT_CREATED)
    nacha_return_code = models.CharField(max_length=8, blank=True)
    overdraft_probability = models.FloatField(default=0.0)
    risk_decision = models.CharField(max_length=32, default="PENDING")
    reason_codes = models.JSONField(default=list, blank=True)
    bypassed_guardrail = models.BooleanField(default=False)
    journal = models.ForeignKey(JournalEntry, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class WebhookDeadLetter(models.Model):
    """Dead-letter queue (DLQ) for failed or deduplicated Plaid/ACH webhook events."""

    class Status(models.TextChoices):
        PROCESSED = "PROCESSED", "Processed"
        DEAD_LETTERED = "DEAD_LETTERED", "Dead Lettered"
        REPLAYED = "REPLAYED", "Replayed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_id = models.CharField(max_length=128, unique=True)
    event_type = models.CharField(max_length=64)
    transfer = models.ForeignKey(
        AchTransfer, null=True, blank=True, on_delete=models.SET_NULL, related_name="webhook_events"
    )
    customer = models.ForeignKey(
        CustomerProfile, null=True, blank=True, on_delete=models.SET_NULL, related_name="webhook_events"
    )
    payload = models.JSONField(default=dict)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PROCESSED)
    retry_count = models.PositiveIntegerField(default=0)
    error_message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]


class VisitEvent(models.Model):
    """First-party product telemetry tracking per-ref visits and interactions."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ref_tag = models.CharField(max_length=64, db_index=True, default="direct")
    session_id = models.CharField(max_length=64, db_index=True)
    event_name = models.CharField(max_length=64, db_index=True)
    path = models.CharField(max_length=128, default="/")
    metadata = models.JSONField(default=dict, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    country_hint = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
