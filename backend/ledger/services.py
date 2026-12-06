import hashlib
import json
from typing import Any, Dict, Tuple
from django.db import IntegrityError, transaction
from django.db.models import Case, F, IntegerField, Sum, Value, When
from django.db.models.functions import Coalesce
from .models import (
    AchTransfer,
    CustomerProfile,
    IdempotencyKey,
    JournalEntry,
    LedgerAccount,
    LedgerPosting,
    WebhookDeadLetter,
)


class IdempotencyConflictError(Exception):
    """Raised when an idempotency key is reused with a different request payload."""


class LedgerInvariantError(Exception):
    """Raised when double-entry conservation or balance rules are violated."""


def compute_request_hash(payload: Dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def get_account_balance_cents(account: LedgerAccount) -> int:
    """Derive current balance from immutable ledger postings (CREDIT - DEBIT)."""
    agg = LedgerPosting.objects.filter(account=account).aggregate(
        credits=Coalesce(
            Sum(
                Case(
                    When(direction=LedgerPosting.Direction.CREDIT, then=F("amount_cents")),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            ),
            0,
        ),
        debits=Coalesce(
            Sum(
                Case(
                    When(direction=LedgerPosting.Direction.DEBIT, then=F("amount_cents")),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            ),
            0,
        ),
    )
    return int(agg["credits"]) - int(agg["debits"])


def verify_ledger_zero_sum() -> Tuple[bool, int, int]:
    """Verify across all journal entries that SUM(CREDIT) == SUM(DEBIT)."""
    totals = LedgerPosting.objects.aggregate(
        credits=Coalesce(
            Sum(
                Case(
                    When(direction=LedgerPosting.Direction.CREDIT, then=F("amount_cents")),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            ),
            0,
        ),
        debits=Coalesce(
            Sum(
                Case(
                    When(direction=LedgerPosting.Direction.DEBIT, then=F("amount_cents")),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            ),
            0,
        ),
    )
    credits = int(totals["credits"])
    debits = int(totals["debits"])
    return credits == debits, credits, debits


def post_double_entry(
    *,
    idempotency_key: str,
    source_account: LedgerAccount,
    dest_account: LedgerAccount,
    amount_cents: int,
    reference_type: str,
    description: str,
) -> JournalEntry:
    """Lock accounts in deterministic UUID order and write balanced DEBIT/CREDIT postings."""
    if amount_cents <= 0:
        raise LedgerInvariantError("Transfer amount must be strictly positive.")
    if source_account.id == dest_account.id:
        raise LedgerInvariantError("Source and destination ledger accounts must differ.")

    ordered_ids = sorted([source_account.id, dest_account.id], key=str)
    locked_accounts = {
        acc.id: acc
        for acc in LedgerAccount.objects.select_for_update()
        .filter(id__in=ordered_ids)
        .order_by("id")
    }
    locked_source = locked_accounts[source_account.id]
    locked_dest = locked_accounts[dest_account.id]

    if not locked_source.allow_negative:
        available = get_account_balance_cents(locked_source)
        if available < amount_cents:
            raise LedgerInvariantError(
                f"Insufficient ledger balance in {locked_source.name}: {available} < {amount_cents}"
            )

    journal = JournalEntry.objects.create(
        idempotency_key=idempotency_key,
        reference_type=reference_type,
        description=description,
        status=JournalEntry.Status.POSTED,
    )
    LedgerPosting.objects.bulk_create(
        [
            LedgerPosting(
                journal=journal,
                account=locked_source,
                direction=LedgerPosting.Direction.DEBIT,
                amount_cents=amount_cents,
            ),
            LedgerPosting(
                journal=journal,
                account=locked_dest,
                direction=LedgerPosting.Direction.CREDIT,
                amount_cents=amount_cents,
            ),
        ]
    )
    return journal


def execute_ach_sweep(
    *,
    customer: CustomerProfile,
    amount_cents: int,
    idempotency_key: str,
    bypass_guardrail: bool = False,
    settle_immediately: bool = False,
) -> Tuple[Dict[str, Any], int, bool]:
    """
    Execute an idempotent, guardrail-checked ACH micro-sweep into Bright Stash.
    Returns (response_payload, http_status_code, was_idempotent_replay).
    """
    from risk_engine.services import evaluate_safe_to_pull

    if amount_cents <= 0:
        raise LedgerInvariantError("Requested sweep amount must be greater than zero.")

    req_hash = compute_request_hash(
        {
            "customer_ref": customer.external_ref,
            "amount_cents": amount_cents,
            "bypass_guardrail": bypass_guardrail,
            "settle_immediately": settle_immediately,
        }
    )

    with transaction.atomic():
        existing = IdempotencyKey.objects.select_for_update().filter(key=idempotency_key).first()
        if existing:
            if existing.request_hash != req_hash:
                raise IdempotencyConflictError(
                    "Idempotency-Key reused with mismatched payload."
                )
            if existing.status in (IdempotencyKey.Status.COMPLETED, IdempotencyKey.Status.FAILED):
                replayed = dict(existing.response_payload)
                replayed["idempotent_replay"] = True
                return replayed, existing.status_code, True

        idem_record, _ = IdempotencyKey.objects.get_or_create(
            key=idempotency_key,
            defaults={
                "endpoint": "/api/ledger/transfers/sweep/",
                "request_hash": req_hash,
                "status": IdempotencyKey.Status.PROCESSING,
            },
        )

        checking = customer.ledger_accounts.get(
            account_type=LedgerAccount.AccountType.EXTERNAL_CHECKING
        )
        stash = customer.ledger_accounts.get(account_type=LedgerAccount.AccountType.BRIGHT_STASH)

        risk_result = evaluate_safe_to_pull(customer=customer, requested_amount_cents=amount_cents)
        decision = risk_result["decision"]
        safe_cap_cents = risk_result["safe_to_sweep_max_cents"]
        overdraft_prob = risk_result["overdraft_probability"]

        if not bypass_guardrail and decision in ("DEFER", "REQUIRE_PLAID_REFRESH"):
            state = (
                AchTransfer.State.REFRESH_REQUIRED
                if decision == "REQUIRE_PLAID_REFRESH"
                else AchTransfer.State.DEFERRED_LOW_LIQUIDITY
            )
            transfer = AchTransfer.objects.create(
                customer=customer,
                source_account=checking,
                dest_account=stash,
                requested_amount_cents=amount_cents,
                approved_amount_cents=0,
                idempotency_key=idempotency_key,
                state=state,
                overdraft_probability=overdraft_prob,
                risk_decision=decision,
                reason_codes=risk_result["reason_codes"],
                bypassed_guardrail=False,
            )
            payload = _serialize_transfer_response(transfer, risk_result, replay=False)
            idem_record.status = IdempotencyKey.Status.COMPLETED
            idem_record.status_code = 200
            idem_record.response_payload = payload
            idem_record.save()
            return payload, 200, False

        approved_cents = amount_cents if bypass_guardrail else min(amount_cents, safe_cap_cents)
        if approved_cents <= 0:
            approved_cents = amount_cents if bypass_guardrail else 0

        journal = post_double_entry(
            idempotency_key=idempotency_key,
            source_account=checking,
            dest_account=stash,
            amount_cents=approved_cents,
            reference_type="ACH_BRIGHT_SWEEP",
            description=(
                f"Bright Stash sweep for {customer.external_ref} "
                f"({'GUARDRAIL_BYPASSED' if bypass_guardrail else decision})"
            ),
        )

        transfer_state = (
            AchTransfer.State.SETTLED
            if settle_immediately
            else AchTransfer.State.PENDING_EXTERNAL_CONFIRMATION
        )
        transfer = AchTransfer.objects.create(
            customer=customer,
            source_account=checking,
            dest_account=stash,
            requested_amount_cents=amount_cents,
            approved_amount_cents=approved_cents,
            idempotency_key=idempotency_key,
            state=transfer_state,
            overdraft_probability=overdraft_prob,
            risk_decision="BYPASSED" if bypass_guardrail else decision,
            reason_codes=risk_result["reason_codes"],
            bypassed_guardrail=bypass_guardrail,
            journal=journal,
        )

        # If guardrail was intentionally bypassed on a high-risk user, simulate real R01/R09 return
        if bypass_guardrail and (
            customer.plaid_available_cents - customer.upcoming_fixed_bills_48h_cents < approved_cents
        ):
            nacha_code = (
                "R09"
                if customer.plaid_current_cents > customer.plaid_available_cents
                else "R01"
            )
            _reverse_transfer_for_return(transfer, nacha_code=nacha_code)

        payload = _serialize_transfer_response(transfer, risk_result, replay=False)
        idem_record.status = IdempotencyKey.Status.COMPLETED
        idem_record.status_code = 201
        idem_record.response_payload = payload
        idem_record.save()
        return payload, 201, False


def _reverse_transfer_for_return(transfer: AchTransfer, *, nacha_code: str) -> None:
    """Create a reversing double-entry journal on R01/R09 instead of deleting rows."""
    if transfer.journal and transfer.journal.status != JournalEntry.Status.REVERSED:
        post_double_entry(
            idempotency_key=f"{transfer.idempotency_key}:rev:{nacha_code}",
            source_account=transfer.dest_account,
            dest_account=transfer.source_account,
            amount_cents=transfer.approved_amount_cents,
            reference_type=f"ACH_RETURN_{nacha_code}",
            description=f"Reversal for {nacha_code} return on transfer {transfer.id}",
        )
        transfer.journal.status = JournalEntry.Status.REVERSED
        transfer.journal.save(update_fields=["status"])

    transfer.state = (
        AchTransfer.State.RETURNED_R09
        if nacha_code == "R09"
        else AchTransfer.State.RETURNED_R01
    )
    transfer.nacha_return_code = nacha_code
    transfer.save(update_fields=["state", "nacha_return_code", "updated_at"])

    transfer.customer.nsf_count_90d += 1
    transfer.customer.save(update_fields=["nsf_count_90d", "updated_at"])


def process_webhook_event(
    *,
    event_id: str,
    event_type: str,
    transfer_id: str = None,
    customer_ref: str = None,
    simulate_transient_failure: bool = False,
) -> Dict[str, Any]:
    """Process a Plaid/ACH webhook idempotently, routing transient failures to DLQ."""
    with transaction.atomic():
        existing = WebhookDeadLetter.objects.select_for_update().filter(event_id=event_id).first()
        if existing and existing.status in (
            WebhookDeadLetter.Status.PROCESSED,
            WebhookDeadLetter.Status.REPLAYED,
        ):
            return {
                "event_id": existing.event_id,
                "status": existing.status,
                "deduplicated": True,
                "transfer_state": existing.transfer.state if existing.transfer else None,
            }

        transfer = AchTransfer.objects.select_for_update().filter(id=transfer_id).first() if transfer_id else None
        customer = (
            transfer.customer
            if transfer
            else CustomerProfile.objects.filter(external_ref=customer_ref).first()
        )

        if simulate_transient_failure:
            dlq, created = WebhookDeadLetter.objects.get_or_create(
                event_id=event_id,
                defaults={
                    "event_type": event_type,
                    "transfer": transfer,
                    "customer": customer,
                    "payload": {
                        "event_id": event_id,
                        "event_type": event_type,
                        "transfer_id": str(transfer.id) if transfer else None,
                        "customer_ref": customer.external_ref if customer else customer_ref,
                    },
                    "status": WebhookDeadLetter.Status.DEAD_LETTERED,
                    "retry_count": 1,
                    "error_message": "Simulated downstream Plaid/Settlement timeout (routed to DLQ).",
                },
            )
            if not created:
                dlq.retry_count += 1
                dlq.status = WebhookDeadLetter.Status.DEAD_LETTERED
                dlq.save(update_fields=["retry_count", "status", "updated_at"])
            return {
                "event_id": dlq.event_id,
                "status": dlq.status,
                "deduplicated": False,
                "dlq_id": str(dlq.id),
                "error": dlq.error_message,
            }

        _apply_webhook_transition(event_type=event_type, transfer=transfer, customer=customer)

        record, _ = WebhookDeadLetter.objects.update_or_create(
            event_id=event_id,
            defaults={
                "event_type": event_type,
                "transfer": transfer,
                "customer": customer,
                "payload": {
                    "event_id": event_id,
                    "event_type": event_type,
                    "transfer_id": str(transfer.id) if transfer else None,
                },
                "status": WebhookDeadLetter.Status.PROCESSED,
                "error_message": "",
            },
        )
        return {
            "event_id": record.event_id,
            "status": record.status,
            "deduplicated": False,
            "transfer_state": transfer.state if transfer else None,
        }


def replay_dead_letter(*, dlq_id: str) -> Dict[str, Any]:
    """Replay a dead-lettered webhook idempotently."""
    with transaction.atomic():
        dlq = WebhookDeadLetter.objects.select_for_update().get(id=dlq_id)
        if dlq.status == WebhookDeadLetter.Status.REPLAYED:
            return {
                "dlq_id": str(dlq.id),
                "event_id": dlq.event_id,
                "status": dlq.status,
                "deduplicated": True,
                "transfer_state": dlq.transfer.state if dlq.transfer else None,
            }

        transfer = (
            AchTransfer.objects.select_for_update().filter(id=dlq.transfer_id).first()
            if dlq.transfer_id
            else None
        )
        _apply_webhook_transition(
            event_type=dlq.event_type,
            transfer=transfer,
            customer=dlq.customer,
        )
        dlq.status = WebhookDeadLetter.Status.REPLAYED
        dlq.retry_count += 1
        dlq.error_message = ""
        dlq.save(update_fields=["status", "retry_count", "error_message", "updated_at"])
        return {
            "dlq_id": str(dlq.id),
            "event_id": dlq.event_id,
            "status": dlq.status,
            "deduplicated": False,
            "transfer_state": transfer.state if transfer else None,
        }


def _apply_webhook_transition(
    *,
    event_type: str,
    transfer: AchTransfer = None,
    customer: CustomerProfile = None,
) -> None:
    if event_type == "ACH.SETTLED" and transfer:
        if transfer.state in (
            AchTransfer.State.ACH_SUBMITTED,
            AchTransfer.State.PENDING_EXTERNAL_CONFIRMATION,
            AchTransfer.State.PAUSED_TOKEN_EXPIRED,
        ):
            transfer.state = AchTransfer.State.SETTLED
            transfer.save(update_fields=["state", "updated_at"])
    elif event_type in ("ACH.RETURN_R01", "ACH.RETURN_R09") and transfer:
        nacha = "R09" if event_type.endswith("R09") else "R01"
        if transfer.state not in (AchTransfer.State.RETURNED_R01, AchTransfer.State.RETURNED_R09):
            _reverse_transfer_for_return(transfer, nacha_code=nacha)
    elif event_type == "PLAID.ITEM_LOGIN_REQUIRED" and customer:
        customer.plaid_item_status = CustomerProfile.PlaidStatus.ITEM_LOGIN_REQUIRED
        customer.save(update_fields=["plaid_item_status", "updated_at"])
        AchTransfer.objects.filter(
            customer=customer,
            state=AchTransfer.State.PENDING_EXTERNAL_CONFIRMATION,
        ).update(state=AchTransfer.State.PAUSED_TOKEN_EXPIRED)
    elif event_type == "PLAID.SYNC_COMPLETE" and customer:
        customer.plaid_item_status = CustomerProfile.PlaidStatus.HEALTHY
        customer.plaid_last_sync_hours_ago = 0.0
        customer.save(update_fields=["plaid_item_status", "plaid_last_sync_hours_ago", "updated_at"])


def _serialize_transfer_response(
    transfer: AchTransfer,
    risk_result: Dict[str, Any],
    *,
    replay: bool,
) -> Dict[str, Any]:
    stash_balance = get_account_balance_cents(transfer.dest_account)
    checking_balance = get_account_balance_cents(transfer.source_account)
    zero_sum_ok, total_credits, total_debits = verify_ledger_zero_sum()
    return {
        "transfer_id": str(transfer.id),
        "customer_ref": transfer.customer.external_ref,
        "idempotency_key": transfer.idempotency_key,
        "idempotent_replay": replay,
        "state": transfer.state,
        "nacha_return_code": transfer.nacha_return_code,
        "requested_amount_cents": transfer.requested_amount_cents,
        "approved_amount_cents": transfer.approved_amount_cents,
        "overdraft_probability": transfer.overdraft_probability,
        "risk_decision": transfer.risk_decision,
        "bypassed_guardrail": transfer.bypassed_guardrail,
        "journal_id": str(transfer.journal_id) if transfer.journal_id else None,
        "stash_balance_cents": stash_balance,
        "checking_mirror_cents": checking_balance,
        "ledger_zero_sum_verified": zero_sum_ok,
        "ledger_total_credits_cents": total_credits,
        "ledger_total_debits_cents": total_debits,
        "risk_assessment": risk_result,
    }
