# BrightGuard: Cash-Flow Safety, Double-Entry Ledger & Pre-Qualification Engine

Built with **Python, Django, Django REST Framework, PostgreSQL, Celery, HistGradientBoosting + SHAP, and Next.js + TypeScript**, using Bright Money's live typography (`Figtree`) and design system (`#17c95f` Malachite Green, `#0e1e14` Deep Forest).

## What It Solves
1. **Safe-to-Pull ML + Selective Plaid Refresh (`risk_engine`):**
   - Models 48-hour overdraft / NACHA `R01` / `R09` risk across Plaid `current` vs. `available` balances, pending fixed bills, batch snapshot staleness, payday cadence, and 90-day NSF counts.
   - Out-of-time backtest (6,000 sequential paycheck-to-paycheck sweeps, 1,200 temporal holdout with intraday shock noise): **0.8177 ROC-AUC** (beats 0.7887 static heuristic), **0.7247 PR-AUC**, **0.17 Brier score**, **73.9% overdraft reduction** (`486 -> 127`), while triggering live Plaid refreshes on **42.2%** of uncertain/gap episodes (**57.8% API call cost saved**).
2. **Idempotent Double-Entry PostgreSQL Ledger & DLQ Replay (`ledger`):**
   - Immutable `JournalEntry` + `LedgerPosting` (`SUM(CREDIT) == SUM(DEBIT)` enforced across every write).
   - Edge `IdempotencyKey` tracking + deterministic account-UUID-ordered `SELECT ... FOR UPDATE` locks.
   - Explicit ACH state machine (`PENDING_EXTERNAL_CONFIRMATION`, `SETTLED`, `RETURNED_R01`, `RETURNED_R09`, `PAUSED_TOKEN_EXPIRED`) + `WebhookDeadLetter` replay.
3. **Bright Builder Metro 2 Guardrail, Pre-Qual & Fixed Calculator (`credit_guard`):**
   - Prevents 50–75 pt FICO drops on `$50`–`$200` secured lines by scheduling `T+2` ACH pre-pays to keep statement-close utilization `<= 9.0%`.
   - Routes high-DTI / recent-NSF borrowers away from third-party loan rejections toward Bright Builder first, and fixes the live `0% APR` divide-by-zero regression found in `brightmoney.co`'s `calculator_logic.js`.

## Quick Start (Local)
```bash
# Backend (Django + DRF + ML)
cd backend
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_brightguard
.venv/bin/pytest -v
.venv/bin/python manage.py runserver 8000

# Frontend (Next.js + Tailwind)
cd ../frontend
npm run dev
```

## Full PostgreSQL + Redis + Celery Stack (Docker)
```bash
docker compose up --build
```

## Author & License
- **Author:** Sriram Kommalapudi (Pune Institute of Computer Technology, B.E. Computer Engineering '27)
- **Portfolio:** https://sriram-kommalapudi-portfolio.vercel.app
- **GitHub:** https://github.com/StrungPattern-coder
- **LinkedIn:** https://linkedin.com/in/sriram-kommalapudi
- **License:** MIT (Copyright © 2026 Sriram Kommalapudi. Independent engineering prototype; not affiliated with Bright Capital Inc.)
