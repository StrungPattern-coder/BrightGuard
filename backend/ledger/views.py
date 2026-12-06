import os
from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .models import (
    AchTransfer,
    CustomerProfile,
    JournalEntry,
    LedgerAccount,
    VisitEvent,
    WebhookDeadLetter,
)
from .serializers import SweepRequestSerializer, WebhookSimulateSerializer
from .services import (
    IdempotencyConflictError,
    LedgerInvariantError,
    execute_ach_sweep,
    get_account_balance_cents,
    process_webhook_event,
    replay_dead_letter,
    verify_ledger_zero_sum,
)


@api_view(["GET"])
def health_check(request):
    zero_sum_ok, credits, debits = verify_ledger_zero_sum()
    return Response(
        {
            "status": "ok",
            "service": "brightguard-api",
            "ledger_zero_sum_verified": zero_sum_ok,
            "total_credits_cents": credits,
            "total_debits_cents": debits,
        }
    )


@api_view(["GET"])
def list_customers(request):
    customers = CustomerProfile.objects.all()
    data = []
    for c in customers:
        stash = c.ledger_accounts.filter(account_type=LedgerAccount.AccountType.BRIGHT_STASH).first()
        data.append(
            {
                "id": str(c.id),
                "external_ref": c.external_ref,
                "full_name": c.full_name,
                "persona_tagline": c.persona_tagline,
                "monthly_income_cents": c.monthly_income_cents,
                "pay_cadence_days": c.pay_cadence_days,
                "days_until_payday": c.days_until_payday,
                "plaid_item_status": c.plaid_item_status,
                "plaid_last_sync_hours_ago": c.plaid_last_sync_hours_ago,
                "plaid_current_cents": c.plaid_current_cents,
                "plaid_available_cents": c.plaid_available_cents,
                "pending_outflows_cents": c.pending_outflows_cents,
                "upcoming_fixed_bills_48h_cents": c.upcoming_fixed_bills_48h_cents,
                "rolling_7d_net_cents": c.rolling_7d_net_cents,
                "rolling_30d_net_cents": c.rolling_30d_net_cents,
                "nsf_count_90d": c.nsf_count_90d,
                "credit_score_est": c.credit_score_est,
                "monthly_debt_payments_cents": c.monthly_debt_payments_cents,
                "card_balances_json": c.card_balances_json,
                "stash_balance_cents": get_account_balance_cents(stash) if stash else 0,
            }
        )
    return Response({"customers": data})


@api_view(["POST"])
def create_ach_sweep(request):
    idempotency_key = request.headers.get("X-Idempotency-Key") or request.data.get("idempotency_key")
    if not idempotency_key:
        return Response(
            {"error": "Missing required X-Idempotency-Key header."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    serializer = SweepRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    v = serializer.validated_data
    customer = get_object_or_404(CustomerProfile, external_ref=v["customer_ref"])

    try:
        payload, code, _ = execute_ach_sweep(
            customer=customer,
            amount_cents=v["amount_cents"],
            idempotency_key=idempotency_key,
            bypass_guardrail=v["bypass_guardrail"],
            settle_immediately=v["settle_immediately"],
        )
        return Response(payload, status=code)
    except IdempotencyConflictError as exc:
        return Response({"error": str(exc)}, status=status.HTTP_409_CONFLICT)
    except LedgerInvariantError as exc:
        return Response({"error": str(exc)}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)


@api_view(["GET"])
def ledger_overview(request):
    customer_ref = request.query_params.get("customer_ref")
    transfers_qs = AchTransfer.objects.select_related("customer", "journal").all()
    journals_qs = JournalEntry.objects.prefetch_related("postings__account").all()
    if customer_ref:
        transfers_qs = transfers_qs.filter(customer__external_ref=customer_ref)
        journals_qs = journals_qs.filter(postings__account__customer__external_ref=customer_ref).distinct()

    transfers = [
        {
            "id": str(t.id),
            "customer_ref": t.customer.external_ref,
            "idempotency_key": t.idempotency_key,
            "state": t.state,
            "nacha_return_code": t.nacha_return_code,
            "requested_amount_cents": t.requested_amount_cents,
            "approved_amount_cents": t.approved_amount_cents,
            "overdraft_probability": t.overdraft_probability,
            "risk_decision": t.risk_decision,
            "bypassed_guardrail": t.bypassed_guardrail,
            "journal_id": str(t.journal_id) if t.journal_id else None,
            "created_at": t.created_at.isoformat(),
        }
        for t in transfers_qs[:25]
    ]

    journals = [
        {
            "id": str(j.id),
            "idempotency_key": j.idempotency_key,
            "reference_type": j.reference_type,
            "description": j.description,
            "status": j.status,
            "created_at": j.created_at.isoformat(),
            "postings": [
                {
                    "account_name": p.account.name,
                    "account_type": p.account.account_type,
                    "direction": p.direction,
                    "amount_cents": p.amount_cents,
                }
                for p in j.postings.all()
            ],
        }
        for j in journals_qs[:20]
    ]

    dlq_events = [
        {
            "id": str(d.id),
            "event_id": d.event_id,
            "event_type": d.event_type,
            "status": d.status,
            "retry_count": d.retry_count,
            "error_message": d.error_message,
            "transfer_id": str(d.transfer_id) if d.transfer_id else None,
            "customer_ref": d.customer.external_ref if d.customer else None,
            "created_at": d.created_at.isoformat(),
        }
        for d in WebhookDeadLetter.objects.select_related("customer").all()[:20]
    ]

    zero_sum_ok, total_credits, total_debits = verify_ledger_zero_sum()
    return Response(
        {
            "ledger_zero_sum_verified": zero_sum_ok,
            "total_credits_cents": total_credits,
            "total_debits_cents": total_debits,
            "transfers": transfers,
            "journals": journals,
            "webhook_events": dlq_events,
        }
    )


@api_view(["POST"])
def ingest_webhook(request):
    serializer = WebhookSimulateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    v = serializer.validated_data
    res = process_webhook_event(
        event_id=v["event_id"],
        event_type=v["event_type"],
        transfer_id=str(v["transfer_id"]) if v.get("transfer_id") else None,
        customer_ref=v.get("customer_ref") or None,
        simulate_transient_failure=v["simulate_transient_failure"],
    )
    return Response(res, status=status.HTTP_200_OK)


@api_view(["POST"])
def replay_dlq_event(request, dlq_id):
    dlq = get_object_or_404(WebhookDeadLetter, id=dlq_id)
    res = replay_dead_letter(dlq_id=str(dlq.id))
    return Response(res, status=status.HTTP_200_OK)


@api_view(["POST"])
def track_visit_event(request):
    data = request.data or {}
    ref_tag = str(data.get("ref_tag") or "direct")[:64]
    session_id = str(data.get("session_id") or "anon")[:64]
    event_name = str(data.get("event_name") or "page_view")[:64]
    path = str(data.get("path") or "/")[:128]
    metadata = data.get("metadata") if isinstance(data.get("metadata"), dict) else {}
    ua = str(request.META.get("HTTP_USER_AGENT", ""))[:300]
    country = str(
        request.META.get("HTTP_CF_IPCOUNTRY")
        or request.META.get("HTTP_X_VERCEL_IP_COUNTRY")
        or ""
    )[:64]

    VisitEvent.objects.create(
        ref_tag=ref_tag,
        session_id=session_id,
        event_name=event_name,
        path=path,
        metadata=metadata,
        user_agent=ua,
        country_hint=country,
    )
    return Response({"recorded": True}, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def telemetry_summary(request):
    expected_key = os.environ.get("TELEMETRY_ADMIN_KEY", "brightguard-owner")
    provided_key = request.query_params.get("key") or request.headers.get("X-Telemetry-Key")
    if provided_key != expected_key:
        return Response({"error": "Invalid telemetry key."}, status=status.HTTP_403_FORBIDDEN)

    by_ref = list(
        VisitEvent.objects.values("ref_tag")
        .annotate(
            events=Count("id"),
            unique_sessions=Count("session_id", distinct=True),
        )
        .order_by("-events")
    )
    recent = [
        {
            "ref_tag": v.ref_tag,
            "session_id": v.session_id,
            "event_name": v.event_name,
            "path": v.path,
            "metadata": v.metadata,
            "country_hint": v.country_hint,
            "user_agent": v.user_agent,
            "created_at": v.created_at.isoformat(),
        }
        for v in VisitEvent.objects.all()[:50]
    ]
    return Response(
        {
            "total_events": VisitEvent.objects.count(),
            "unique_sessions": VisitEvent.objects.values("session_id").distinct().count(),
            "by_ref": by_ref,
            "recent_events": recent,
        }
    )
