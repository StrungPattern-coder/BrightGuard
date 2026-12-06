# BrightGuard Technical Architecture

> Production-grade reliability, cash-flow risk, and credit-guardrail engine built with **Python 3.12, Django 5, Django REST Framework, PostgreSQL, Celery, HistGradientBoosting + TreeSHAP, and Next.js + TypeScript**.

---

## 1. System Topology

```mermaid
flowchart LR
    UI["Next.js 15 Frontend (Figtree + Framer Motion)"] -->|REST + X-Idempotency-Key| API["Django 5 + DRF API"]
    API --> RISK["risk_engine (GBDT + TreeSHAP)"]
    API --> LEDGER["ledger (Double-Entry PostgreSQL)"]
    API --> CREDIT["credit_guard (Metro 2 + Pre-Qual + Calc)"]
    LEDGER -->|SELECT FOR UPDATE + Tx| DB[("PostgreSQL / SQLite")]
    LEDGER -->|Transient Webhook Failure| DLQ["WebhookDeadLetter Queue"]
    DLQ -->|Celery Replay Worker| LEDGER
```

---

## 2. Double-Entry Ledger & Concurrency Guarantees (`backend/ledger/`)

### Schema Design
- **`CustomerProfile`**: Stores consumer banking snapshot telemetry (`plaid_current_cents`, `plaid_available_cents`, `upcoming_fixed_bills_48h_cents`, `plaid_last_sync_hours_ago`, `plaid_item_status`, `nsf_count_90d`, `credit_score_est`).
- **`LedgerAccount`**: Account metadata only (`EXTERNAL_CHECKING`, `BRIGHT_STASH`, `BRIGHT_BUILDER`, `PARTNER_SETTLEMENT`, `SYSTEM_CLEARING`). Balances are **never stored as mutable columns**; they are derived via `SUM(CREDIT) - SUM(DEBIT)` over `LedgerPosting`.
- **`IdempotencyKey`**: Primary-keyed on `key`, stores `request_hash` (SHA-256 of canonical JSON payload), `status` (`PROCESSING | COMPLETED | FAILED`), `status_code`, and cached `response_payload`.
- **`JournalEntry` & `LedgerPosting`**: Append-only immutable transaction headers and postings. Every `JournalEntry` enforces `SUM(DEBIT) == SUM(CREDIT)`. Reversals (`R01`/`R09`) create new compensating journal entries rather than deleting or mutating historical rows.

### Deadlock Prevention & Idempotent Execution (`execute_ach_sweep`)
1. Wrap the sweep inside `transaction.atomic()`.
2. Lock `IdempotencyKey` with `.select_for_update()`. If the key already exists:
   - Mismatched `request_hash` raises `IdempotencyConflictError` (`409 Conflict`).
   - `COMPLETED` / `FAILED` returns the cached response with `idempotent_replay: true` and **zero** new ledger writes.
3. Evaluate `evaluate_safe_to_pull()` before debiting (unless `bypass_guardrail=True`).
4. Lock source and destination `LedgerAccount` rows in **deterministic UUID string order** (`order_by("id")`) via `.select_for_update()` to eliminate AB/BA cycle deadlocks under concurrent transfers.
5. Insert balanced `DEBIT` and `CREDIT` postings and update `AchTransfer` state.

### ACH State Machine & DLQ Replay
- States: `INTENT_CREATED -> RISK_CHECKED -> DEFERRED_LOW_LIQUIDITY | REFRESH_REQUIRED | PENDING_EXTERNAL_CONFIRMATION -> SETTLED | PAUSED_TOKEN_EXPIRED | RETURNED_R01 | RETURNED_R09`.
- Incoming webhook events deduplicate by unique `event_id` in `WebhookDeadLetter` (at-least-once safe). Transient downstream failures persist to `DEAD_LETTERED` and recover idempotently via `replay_dead_letter` (and Celery task `replay_dlq_task`).

---

## 3. Cash-Flow Safe-to-Pull ML Engine (`backend/risk_engine/`)

### Feature Engineering (`features.py`)
10 domain features derived from open-banking telemetry:
- `available_to_requested_ratio`, `current_available_gap_dollars` (captures NACHA `R09` uncollected funds)
- `projected_cushion_dollars` (`plaid_available - upcoming_fixed_bills_48h - requested`)
- `staleness_hours` (batch snapshot age), `days_until_payday`, `pay_cadence_days`
- `rolling_7d_net_dollars`, `rolling_30d_net_dollars`, `nsf_count_90d`, `token_expired_flag`

### Out-of-Time Temporal Validation & Baselines (`train_model.py`)
Trained on 6,000 sequential paycheck-to-paycheck episodes with unobserved intraday shock noise (`4,800` train / `1,200` strict out-of-time holdout):

| Model / Policy | Holdout ROC-AUC | PR-AUC | Brier Score |
|---|---:|---:|---:|
| Static Cushion Heuristic (`avail - bills - req >= $35`) | `0.7887` | - | - |
| Standardized Logistic Regression | `0.8142` | - | `0.1726` |
| **BrightGuard `HistGradientBoostingClassifier`** | **`0.8177`** | **`0.7247`** | **`0.1700`** |

- **Backtest Impact:** Cuts simulated overdrafts by **`73.9%`** (`486 -> 127`) while invoking live Plaid `/accounts/balance/get` only on the uncertain/uncollected-gap band (**`42.2%`** refresh rate, saving **`57.8%`** of live aggregator API calls).
- **Explainability:** Real per-prediction `shap.TreeExplainer` log-odds attributions + binary-search `safe_to_sweep_max_cents` keeping `>= $35` liquidity buffer.

---

## 4. Metro 2 Guardrail, Pre-Qual & Calculator Fix (`backend/credit_guard/`)
- **Metro 2 Statement-Close Guardrail (`evaluate_bright_builder_guardrail`):** Schedules an automated ACH pre-pay `T+2` business days before `statement_closing_date` to keep small-limit secured lines (`$50`–`$200`) `<= 9.0%` utilization (`$4.50` on a `$50` line), avoiding `10%`/`30%`/`50%` FICO cliffs.
- **Cash-Flow Pre-Qualification (`evaluate_loan_prequal`):** Scores DTI, 90-day NSF count, credit estimate, and 24-month net interest saved after origination fees; routes risky profiles to Bright Builder first instead of third-party loan rejections.
- **Amortization Fix (`compute_amortization_exact`):** Eliminates the `0% APR` divide-by-zero regression (`0/0 -> NaN -> $0`) observed in `calculator_logic.js`.
