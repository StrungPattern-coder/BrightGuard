import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from credit_guard.services import (
    compute_amortization_exact,
    evaluate_bright_builder_guardrail,
    evaluate_loan_prequal,
)
from ledger.models import AchTransfer, CustomerProfile, LedgerAccount, WebhookDeadLetter
from ledger.services import (
    IdempotencyConflictError,
    execute_ach_sweep,
    get_account_balance_cents,
    process_webhook_event,
    replay_dead_letter,
    verify_ledger_zero_sum,
)


@pytest.mark.django_db
def test_double_entry_and_idempotent_replay_and_conflict():
    call_command("seed_brightguard")
    priya = CustomerProfile.objects.get(external_ref="priya_near_prime")
    stash = priya.ledger_accounts.get(account_type=LedgerAccount.AccountType.BRIGHT_STASH)
    before_stash = get_account_balance_cents(stash)

    res1, code1, replay1 = execute_ach_sweep(
        customer=priya,
        amount_cents=5000,
        idempotency_key="idem-priya-001",
    )
    assert code1 == 201
    assert replay1 is False
    assert res1["approved_amount_cents"] == 5000
    assert get_account_balance_cents(stash) == before_stash + 5000

    # Retry with exact same idempotency key -> returns cached response, NO double debit
    res2, code2, replay2 = execute_ach_sweep(
        customer=priya,
        amount_cents=5000,
        idempotency_key="idem-priya-001",
    )
    assert code2 == 201
    assert replay2 is True
    assert res2["journal_id"] == res1["journal_id"]
    assert get_account_balance_cents(stash) == before_stash + 5000

    # Reusing same idempotency key with different payload must raise conflict
    with pytest.raises(IdempotencyConflictError):
        execute_ach_sweep(
            customer=priya,
            amount_cents=7500,
            idempotency_key="idem-priya-001",
        )

    zero_ok, credits, debits = verify_ledger_zero_sum()
    assert zero_ok is True
    assert credits == debits


@pytest.mark.django_db
def test_guardrail_blocks_r09_uncollected_overdraft_while_bypass_reverses():
    call_command("seed_brightguard")
    carlos = CustomerProfile.objects.get(external_ref="carlos_r09_gig")
    stash = carlos.ledger_accounts.get(account_type=LedgerAccount.AccountType.BRIGHT_STASH)
    initial_stash = get_account_balance_cents(stash)

    # With BrightGuard ON: Carlos ($480 current vs $65 available) should NOT blindly sweep $80
    guarded_res, code, _ = execute_ach_sweep(
        customer=carlos,
        amount_cents=8000,
        idempotency_key="idem-carlos-guarded",
        bypass_guardrail=False,
    )
    assert code == 200
    assert guarded_res["state"] in (
        AchTransfer.State.DEFERRED_LOW_LIQUIDITY,
        AchTransfer.State.REFRESH_REQUIRED,
    )
    assert guarded_res["approved_amount_cents"] == 0
    assert get_account_balance_cents(stash) == initial_stash

    # Bypassing BrightGuard triggers R09 return & reversing double-entry journal
    bypass_res, code_b, _ = execute_ach_sweep(
        customer=carlos,
        amount_cents=8000,
        idempotency_key="idem-carlos-bypass",
        bypass_guardrail=True,
    )
    assert code_b == 201
    assert bypass_res["state"] == AchTransfer.State.RETURNED_R09
    assert bypass_res["nacha_return_code"] == "R09"
    assert get_account_balance_cents(stash) == initial_stash
    zero_ok, _, _ = verify_ledger_zero_sum()
    assert zero_ok is True


@pytest.mark.django_db
def test_webhook_dlq_and_idempotent_replay_and_token_pause():
    call_command("seed_brightguard")
    priya = CustomerProfile.objects.get(external_ref="priya_near_prime")
    res, _, _ = execute_ach_sweep(
        customer=priya,
        amount_cents=4000,
        idempotency_key="idem-priya-dlq",
        settle_immediately=False,
    )
    transfer_id = res["transfer_id"]

    # Transient webhook failure routes to DLQ
    dlq_res = process_webhook_event(
        event_id="evt-settle-001",
        event_type="ACH.SETTLED",
        transfer_id=transfer_id,
        simulate_transient_failure=True,
    )
    assert dlq_res["status"] == WebhookDeadLetter.Status.DEAD_LETTERED

    # Replay transitions transfer to SETTLED
    replayed = replay_dead_letter(dlq_id=dlq_res["dlq_id"])
    assert replayed["status"] == WebhookDeadLetter.Status.REPLAYED
    assert replayed["transfer_state"] == AchTransfer.State.SETTLED

    # Replaying again is a safe no-op
    replayed_twice = replay_dead_letter(dlq_id=dlq_res["dlq_id"])
    assert replayed_twice["deduplicated"] is True


def test_bright_builder_metro2_guardrail_and_exact_zero_apr_calc():
    # $18 balance on $50 Bright Builder line = 36% utilization (30%+ FICO cliff!)
    guard = evaluate_bright_builder_guardrail(
        credit_limit_cents=5000,
        current_balance_cents=1800,
        pending_draws_cents=0,
        days_to_statement_close=3,
        ach_settlement_days=2,
    )
    assert guard["unprotected_utilization_pct"] == 36.0
    assert guard["guarded_utilization_pct"] == 9.0
    assert guard["required_prepay_cents"] == 1350
    assert guard["guardrail_status"] == "AUTO_PREPAY_SCHEDULED"

    # $10,000 at 0% APR over 2 years must be $416.67/mo (not $0 like Bright's live JS bug!)
    calc = compute_amortization_exact(
        principal_dollars=10000.0,
        annual_rate_pct=0.0,
        tenure_years=2.0,
    )
    assert calc["monthly_emi_dollars"] == 416.67
    assert calc["total_repayment_dollars"] == 10000.0
    assert calc["bright_live_js_monthly_emi_dollars"] == 0.0
    assert calc["live_js_bug_detected"] is True


def test_prequal_routes_risky_user_to_bright_builder_and_near_prime_to_loan():
    risky = evaluate_loan_prequal(
        monthly_income_cents=350000,
        monthly_debt_payments_cents=180000,
        rolling_30d_net_cents=-4000,
        nsf_count_90d=2,
        credit_score_est=585,
        cards=[{"name": "Card A", "balance_cents": 250000, "apr_pct": 28.0}],
    )
    assert risky["recommended_route"] == "BRIGHT_BUILDER_FIRST"

    prime = evaluate_loan_prequal(
        monthly_income_cents=650000,
        monthly_debt_payments_cents=120000,
        rolling_30d_net_cents=85000,
        nsf_count_90d=0,
        credit_score_est=720,
        cards=[{"name": "Card A", "balance_cents": 750000, "apr_pct": 28.9}],
    )
    assert prime["recommended_route"] == "PARTNER_CONSOLIDATION_LOAN"
    assert prime["net_savings_24m_dollars"] > 120.0


@pytest.mark.django_db
def test_api_endpoints_smoke():
    call_command("seed_brightguard")
    client = APIClient()
    assert client.get("/api/ledger/health/").status_code == 200
    assert len(client.get("/api/ledger/customers/").json()["customers"]) == 4
    eval_resp = client.post(
        "/api/risk/evaluate/",
        {"customer_ref": "maya_paycheck", "requested_amount_cents": 4500},
        format="json",
    )
    assert eval_resp.status_code == 200
    eval_json = eval_resp.json()
    assert "shap_attributions" in eval_json
    assert eval_json["execution_authority"]["tier"] in (
        "AUTO_EXECUTE",
        "SELECTIVE_CONFIRM",
        "CONSTRAINT_BLOCKED",
    )
    metrics_resp = client.get("/api/risk/metrics/")
    assert metrics_resp.status_code == 200
    m = metrics_resp.json()
    assert m["roc_auc"] > m["baselines"]["static_cushion_heuristic_auc"]
    assert len(m["calibration_bins"]) == 5
    assert client.get("/api/credit/audit-report/").status_code == 200

    # First-party visit telemetry & protected summary endpoint
    track_resp = client.post(
        "/api/ledger/track/",
        {
            "ref_tag": "varun",
            "session_id": "sess-varun-1",
            "event_name": "page_view",
            "path": "/brief",
        },
        format="json",
    )
    assert track_resp.status_code == 201
    assert client.get("/api/ledger/telemetry/").status_code == 403
    summary_resp = client.get("/api/ledger/telemetry/?key=brightguard-owner")
    assert summary_resp.status_code == 200
    sjson = summary_resp.json()
    assert sjson["by_ref"][0]["ref_tag"] == "varun"
    assert sjson["events_by_type"][0]["event_name"] == "page_view"

    # Simulated fast virtual-clock bot scanner must be flagged as is_bot=True
    for _ in range(4):
        client.post(
            "/api/ledger/track/",
            {
                "ref_tag": "avi",
                "session_id": "bot-scanner-fast",
                "event_name": "engaged_heartbeat",
                "path": "/brief",
            },
            format="json",
        )
    bot_check = client.get("/api/ledger/telemetry/?key=brightguard-owner&hide_bots=true").json()
    assert bot_check["bot_events_count"] == 4
    assert all(e["session_id"] != "bot-scanner-fast" for e in bot_check["recent_events"])

    del_resp = client.delete("/api/ledger/telemetry/?ref=varun", HTTP_X_TELEMETRY_KEY="brightguard-owner")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted_events"] == 1


@pytest.mark.django_db
def test_concurrent_same_key_and_distinct_keys_preserve_zero_sum():
    call_command("seed_brightguard")
    priya = CustomerProfile.objects.get(external_ref="priya_near_prime")
    stash = priya.ledger_accounts.get(account_type=LedgerAccount.AccountType.BRIGHT_STASH)
    start_stash = get_account_balance_cents(stash)

    # Simulate 5 duplicate network retries for the same sweep key
    results = [
        execute_ach_sweep(
            customer=priya,
            amount_cents=2500,
            idempotency_key="idem-burst-001",
        )
        for _ in range(5)
    ]
    assert results[0][2] is False
    assert all(r[2] is True for r in results[1:])
    assert len({r[0]["journal_id"] for r in results}) == 1
    assert get_account_balance_cents(stash) == start_stash + 2500

    # Distinct sweeps must accumulate deterministically and conserve zero-sum
    execute_ach_sweep(customer=priya, amount_cents=1500, idempotency_key="idem-burst-002")
    assert get_account_balance_cents(stash) == start_stash + 4000
    zero_ok, credits, debits = verify_ledger_zero_sum()
    assert zero_ok is True
    assert credits == debits


@pytest.mark.django_db
def test_create_random_customer_preserves_zero_sum():
    call_command("seed_brightguard")
    client = APIClient()
    resp = client.post("/api/ledger/customers/random/", {}, format="json")
    assert resp.status_code == 201
    cust = resp.json()["customer"]
    assert cust["full_name"] == "Customer 5"
    assert cust["is_custom"] is True
    assert cust["stash_balance_cents"] > 0

    zero_ok, credits, debits = verify_ledger_zero_sum()
    assert zero_ok is True
    assert credits == debits

    # Base demo personas are protected; custom test customers delete cleanly preserving zero-sum
    assert client.delete("/api/ledger/customers/carlos_r09_gig/").status_code == 400
    del_resp = client.delete(f"/api/ledger/customers/{cust['external_ref']}/")
    assert del_resp.status_code == 200
    assert CustomerProfile.objects.filter(external_ref=cust["external_ref"]).count() == 0
    zero_ok_after, c_after, d_after = verify_ledger_zero_sum()
    assert zero_ok_after is True
    assert c_after == d_after
