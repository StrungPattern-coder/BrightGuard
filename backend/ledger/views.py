import os
import random
import re
import uuid
from django.db import transaction
from django.db.models import Count, Max, Min, Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .models import (
    AchTransfer,
    CustomerProfile,
    JournalEntry,
    LedgerAccount,
    LedgerPosting,
    VisitEvent,
    WebhookDeadLetter,
)
from .serializers import SweepRequestSerializer, WebhookSimulateSerializer
from .services import (
    IdempotencyConflictError,
    LedgerInvariantError,
    execute_ach_sweep,
    get_account_balance_cents,
    post_double_entry,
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


BASE_CUSTOMER_REFS = {
    "carlos_r09_gig",
    "elena_token_expired",
    "maya_paycheck",
    "priya_near_prime",
}


def _serialize_customer(c: CustomerProfile) -> dict:
    """Serialize customer profile telemetry alongside derived Bright Stash balance."""
    stash = c.ledger_accounts.filter(account_type=LedgerAccount.AccountType.BRIGHT_STASH).first()
    return {
        "id": str(c.id),
        "external_ref": c.external_ref,
        "full_name": c.full_name,
        "is_custom": c.external_ref not in BASE_CUSTOMER_REFS,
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


def _customer_sort_key(c: CustomerProfile):
    match = re.search(r"(\d+)", c.full_name or "")
    return (0, int(match.group(1)), c.created_at) if match else (1, 0, c.created_at)


@api_view(["GET"])
def list_customers(request):
    customers = sorted(CustomerProfile.objects.all(), key=_customer_sort_key)
    return Response({"customers": [_serialize_customer(c) for c in customers]})


@api_view(["POST"])
def create_random_customer(request):
    """Create a numbered random test customer with full double-entry ledger accounts."""
    with transaction.atomic():
        next_num = CustomerProfile.objects.count() + 1
        avail_dollars = random.randint(55, 1350)
        pending_gap = random.choice([0, 0, random.randint(60, 420)])
        bills_dollars = random.choice([0, 35, 75, 140, 220])
        staleness = round(random.uniform(0.5, 28.0), 1)
        token_status = (
            CustomerProfile.PlaidStatus.ITEM_LOGIN_REQUIRED
            if random.random() < 0.12
            else CustomerProfile.PlaidStatus.HEALTHY
        )
        income_dollars = random.randint(2900, 7400)
        credit_score = random.randint(575, 740)
        nsf_90d = random.choice([0, 0, 1, 2])
        debt_pct = random.uniform(0.18, 0.48)
        card1_bal = random.randint(900, 5200) * 100
        card2_bal = random.randint(500, 2800) * 100
        initial_stash_cents = random.randint(45, 380) * 100

        if token_status == CustomerProfile.PlaidStatus.ITEM_LOGIN_REQUIRED:
            tagline = "Random Test Case: Expired Bank Login (Needs Re-Auth)"
        elif pending_gap >= 60:
            tagline = f"Random Test Case: Pending Check Hold (${avail_dollars + pending_gap} vs ${avail_dollars} spendable)"
        elif avail_dollars - bills_dollars < 45:
            tagline = f"Random Test Case: Tight Bills Cushion (${avail_dollars} spendable vs ${bills_dollars} bills)"
        else:
            tagline = f"Random Test Case: Healthy Cash Flow (${avail_dollars} spendable, score ~{credit_score})"

        ext_ref = f"customer_{next_num}_{uuid.uuid4().hex[:6]}"
        customer = CustomerProfile.objects.create(
            external_ref=ext_ref,
            full_name=f"Customer {next_num}",
            persona_tagline=tagline,
            monthly_income_cents=income_dollars * 100,
            pay_cadence_days=random.choice([7, 14, 30]),
            days_until_payday=random.randint(1, 12),
            plaid_item_status=token_status,
            plaid_last_sync_hours_ago=staleness,
            plaid_current_cents=(avail_dollars + pending_gap) * 100,
            plaid_available_cents=avail_dollars * 100,
            pending_outflows_cents=pending_gap * 100,
            upcoming_fixed_bills_48h_cents=bills_dollars * 100,
            rolling_7d_net_cents=random.randint(-120, 280) * 100,
            rolling_30d_net_cents=random.randint(-150, 750) * 100,
            nsf_count_90d=nsf_90d,
            credit_score_est=credit_score,
            monthly_debt_payments_cents=int(income_dollars * debt_pct) * 100,
            card_balances_json=[
                {"name": "Primary Credit Card", "balance_cents": card1_bal, "apr_pct": round(random.uniform(22.9, 29.5), 2)},
                {"name": "Secondary Store Card", "balance_cents": card2_bal, "apr_pct": round(random.uniform(24.0, 29.9), 2)},
            ],
        )
        checking = LedgerAccount.objects.create(
            customer=customer,
            account_type=LedgerAccount.AccountType.EXTERNAL_CHECKING,
            name=f"{customer.full_name} Checking Rail",
            allow_negative=True,
        )
        stash = LedgerAccount.objects.create(
            customer=customer,
            account_type=LedgerAccount.AccountType.BRIGHT_STASH,
            name=f"{customer.full_name} Bright Stash",
            allow_negative=False,
        )
        LedgerAccount.objects.create(
            customer=customer,
            account_type=LedgerAccount.AccountType.BRIGHT_BUILDER,
            name=f"{customer.full_name} Bright Builder Line",
            allow_negative=False,
        )
        post_double_entry(
            idempotency_key=f"seed-random-{customer.external_ref}",
            source_account=checking,
            dest_account=stash,
            amount_cents=initial_stash_cents,
            reference_type="SEED_OPENING_BALANCE",
            description=f"Opening Bright Stash balance for {customer.full_name}",
        )
    return Response({"customer": _serialize_customer(customer)}, status=status.HTTP_201_CREATED)


@api_view(["DELETE"])
def delete_custom_customer(request, customer_ref: str):
    """Delete a user-created test customer and its balanced ledger journals."""
    if customer_ref in BASE_CUSTOMER_REFS:
        return Response(
            {"error": "Default demo customers cannot be deleted."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    customer = get_object_or_404(CustomerProfile, external_ref=customer_ref)
    with transaction.atomic():
        AchTransfer.objects.filter(customer=customer).delete()
        WebhookDeadLetter.objects.filter(customer=customer).delete()
        journal_ids = list(
            LedgerPosting.objects.filter(account__customer=customer)
            .values_list("journal_id", flat=True)
            .distinct()
        )
        if journal_ids:
            JournalEntry.objects.filter(id__in=journal_ids).delete()
        customer.delete()
    return Response({"deleted": customer_ref}, status=status.HTTP_200_OK)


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
            "customer_name": t.customer.full_name,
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


def _detect_scanner_bot_sessions() -> set[str]:
    """Identify headless link-preview/security scanners firing accelerated virtual-clock heartbeats."""
    bot_sessions: set[str] = set()
    rows = (
        VisitEvent.objects.filter(event_name="engaged_heartbeat")
        .values("session_id")
        .annotate(cnt=Count("id"), first=Min("created_at"), last=Max("created_at"))
        .filter(cnt__gte=3)
    )
    for r in rows:
        span_sec = (r["last"] - r["first"]).total_seconds()
        avg_interval = span_sec / max(r["cnt"] - 1, 1)
        # Real browsers fire engaged_heartbeat every 30s; headless crawlers fast-forward timers (<12s avg)
        if avg_interval < 12.0:
            bot_sessions.add(r["session_id"])
    return bot_sessions


@api_view(["GET", "DELETE"])
def telemetry_summary(request):
    expected_key = os.environ.get("TELEMETRY_ADMIN_KEY", "brightguard-owner")
    provided_key = request.query_params.get("key") or request.headers.get("X-Telemetry-Key")
    if provided_key != expected_key:
        return Response({"error": "Invalid telemetry key."}, status=status.HTTP_403_FORBIDDEN)

    bot_sessions = _detect_scanner_bot_sessions()
    ref_filter = request.query_params.get("ref")
    bots_only = request.query_params.get("bots") == "true"
    hide_bots = request.query_params.get("hide_bots") == "true"

    if request.method == "DELETE":
        qs = VisitEvent.objects.all()
        if bots_only:
            qs = qs.filter(session_id__in=bot_sessions)
        elif ref_filter:
            qs = qs.filter(ref_tag=ref_filter)
        deleted_count, _ = qs.delete()
        return Response(
            {"deleted_events": deleted_count, "ref_tag": ref_filter or ("bots" if bots_only else "all")}
        )

    bot_q = Q(session_id__in=bot_sessions)
    human_q = ~bot_q

    by_ref = [
        {
            "ref_tag": row["ref_tag"],
            "events": row["events"],
            "unique_sessions": row["unique_sessions"],
            "page_views": row["page_views"],
            "heartbeats": row["heartbeats"],
            "last_seen_at": row["last_seen_at"].isoformat() if row["last_seen_at"] else None,
            "human_events": row["human_events"],
            "human_sessions": row["human_sessions"],
            "human_heartbeats": row["human_heartbeats"],
            "human_last_seen_at": (
                row["human_last_seen_at"].isoformat() if row["human_last_seen_at"] else None
            ),
            "bot_sessions": row["bot_sessions"],
        }
        for row in VisitEvent.objects.values("ref_tag")
        .annotate(
            events=Count("id"),
            unique_sessions=Count("session_id", distinct=True),
            page_views=Count("id", filter=Q(event_name="page_view")),
            heartbeats=Count("id", filter=Q(event_name="engaged_heartbeat")),
            last_seen_at=Max("created_at"),
            human_events=Count("id", filter=human_q),
            human_sessions=Count("session_id", distinct=True, filter=human_q),
            human_heartbeats=Count("id", filter=human_q & Q(event_name="engaged_heartbeat")),
            human_last_seen_at=Max("created_at", filter=human_q),
            bot_sessions=Count("session_id", distinct=True, filter=bot_q),
        )
        .order_by("-human_events", "-events")
    ]
    events_by_type = list(
        VisitEvent.objects.filter(human_q)
        .values("event_name")
        .annotate(count=Count("id"))
        .order_by("-count")
    )
    recent_qs = VisitEvent.objects.all()
    if ref_filter:
        recent_qs = recent_qs.filter(ref_tag=ref_filter)
    if hide_bots and bot_sessions:
        recent_qs = recent_qs.exclude(session_id__in=bot_sessions)
    recent = [
        {
            "ref_tag": v.ref_tag,
            "session_id": v.session_id,
            "event_name": v.event_name,
            "path": v.path,
            "metadata": v.metadata,
            "country_hint": v.country_hint,
            "user_agent": v.user_agent,
            "is_bot": v.session_id in bot_sessions,
            "created_at": v.created_at.isoformat(),
        }
        for v in recent_qs[:100]
    ]
    return Response(
        {
            "total_events": VisitEvent.objects.count(),
            "unique_sessions": VisitEvent.objects.values("session_id").distinct().count(),
            "human_total_events": VisitEvent.objects.filter(human_q).count(),
            "human_unique_sessions": VisitEvent.objects.filter(human_q)
            .values("session_id")
            .distinct()
            .count(),
            "bot_events_count": VisitEvent.objects.filter(bot_q).count(),
            "by_ref": by_ref,
            "events_by_type": events_by_type,
            "recent_events": recent,
        }
    )
