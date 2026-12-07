const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://127.0.0.1:8000";

export interface CardBalance {
  name: string;
  balance_cents: number;
  apr_pct: number;
}

export interface CustomerProfile {
  id: string;
  external_ref: string;
  full_name: string;
  is_custom?: boolean;
  persona_tagline: string;
  monthly_income_cents: number;
  pay_cadence_days: number;
  days_until_payday: number;
  plaid_item_status: "HEALTHY" | "ITEM_LOGIN_REQUIRED";
  plaid_last_sync_hours_ago: number;
  plaid_current_cents: number;
  plaid_available_cents: number;
  pending_outflows_cents: number;
  upcoming_fixed_bills_48h_cents: number;
  rolling_7d_net_cents: number;
  rolling_30d_net_cents: number;
  nsf_count_90d: number;
  credit_score_est: number;
  monthly_debt_payments_cents: number;
  card_balances_json: CardBalance[];
  stash_balance_cents: number;
}

export interface ShapAttribution {
  feature: string;
  label: string;
  value: number;
  shap_impact: number;
  direction: "INCREASES_RISK" | "REDUCES_RISK";
}

export interface ExecutionAuthority {
  tier: "AUTO_EXECUTE" | "SELECTIVE_CONFIRM" | "CONSTRAINT_BLOCKED";
  ambiguity: "LOW" | "MEDIUM" | "HIGH";
  verifiability: "DETERMINISTIC_PASS" | "REQUIRES_LIVE_PLAID_VERIFY" | "INVARIANT_FAILED";
  consequence: "LOW" | "HIGH_NSF_OR_RETURN_RISK";
  policy_note: string;
}

export interface RiskEvaluation {
  customer_ref: string;
  requested_amount_cents: number;
  safe_to_sweep_max_cents: number;
  overdraft_probability: number;
  decision: "APPROVE" | "CAP_AND_APPROVE" | "DEFER" | "REQUIRE_PLAID_REFRESH";
  execution_authority: ExecutionAuthority;
  selective_plaid_refresh_needed: boolean;
  estimated_nsf_fee_saved_cents: number;
  uncollected_gap_cents: number;
  projected_cushion_cents: number;
  reason_codes: string[];
  shap_attributions: ShapAttribution[];
}

export interface ModelMetrics {
  model_type: string;
  training_samples: number;
  test_samples: number;
  roc_auc: number;
  pr_auc: number;
  brier_score: number;
  backtest_naive_overdrafts: number;
  backtest_brightguard_overdrafts: number;
  overdraft_reduction_pct: number;
  selective_plaid_refresh_rate_pct: number;
  plaid_api_cost_saved_pct: number;
}

export interface LedgerOverview {
  ledger_zero_sum_verified: boolean;
  total_credits_cents: number;
  total_debits_cents: number;
  transfers: Array<{
    id: string;
    customer_ref: string;
    customer_name?: string;
    idempotency_key: string;
    state: string;
    nacha_return_code: string;
    requested_amount_cents: number;
    approved_amount_cents: number;
    overdraft_probability: number;
    risk_decision: string;
    bypassed_guardrail: boolean;
    journal_id: string | null;
    created_at: string;
  }>;
  journals: Array<{
    id: string;
    idempotency_key: string;
    reference_type: string;
    description: string;
    status: string;
    created_at: string;
    postings: Array<{
      account_name: string;
      account_type: string;
      direction: "DEBIT" | "CREDIT";
      amount_cents: number;
    }>;
  }>;
  webhook_events: Array<{
    id: string;
    event_id: string;
    event_type: string;
    status: string;
    retry_count: number;
    error_message: string;
    transfer_id: string | null;
    customer_ref: string | null;
    created_at: string;
  }>;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `API error ${res.status}`);
  }
  return data as T;
}

export const formatUsd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });

export const fetchCustomers = () =>
  apiFetch<{ customers: CustomerProfile[] }>("/api/ledger/customers/");

export const createRandomCustomer = () =>
  apiFetch<{ customer: CustomerProfile }>("/api/ledger/customers/random/", {
    method: "POST",
    body: JSON.stringify({}),
  });

export const deleteCustomCustomer = (customerRef: string) =>
  apiFetch<{ deleted: string }>(`/api/ledger/customers/${encodeURIComponent(customerRef)}/`, {
    method: "DELETE",
  });

export const fetchModelMetrics = () =>
  apiFetch<ModelMetrics>("/api/risk/metrics/");

export const evaluateRisk = (payload: Record<string, unknown>) =>
  apiFetch<RiskEvaluation>("/api/risk/evaluate/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const refreshPlaidSnapshot = (customer_ref: string) =>
  apiFetch<{
    customer_ref: string;
    plaid_item_status: string;
    plaid_last_sync_hours_ago: number;
    plaid_available_cents: number;
    resumed_paused_transfers: number;
  }>("/api/risk/plaid-refresh/", {
    method: "POST",
    body: JSON.stringify({ customer_ref }),
  });

export const executeAchSweep = (
  payload: {
    customer_ref: string;
    amount_cents: number;
    bypass_guardrail: boolean;
    settle_immediately: boolean;
  },
  idempotencyKey: string
) =>
  apiFetch<Record<string, unknown>>("/api/ledger/transfers/sweep/", {
    method: "POST",
    headers: { "X-Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });

export const fetchLedgerOverview = (customerRef?: string) =>
  apiFetch<LedgerOverview>(
    customerRef
      ? `/api/ledger/overview/?customer_ref=${encodeURIComponent(customerRef)}`
      : "/api/ledger/overview/"
  );

export const simulateWebhook = (payload: {
  event_id: string;
  event_type: string;
  transfer_id?: string | null;
  customer_ref?: string | null;
  simulate_transient_failure?: boolean;
}) =>
  apiFetch<Record<string, unknown>>("/api/ledger/webhooks/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const replayDlq = (dlqId: string) =>
  apiFetch<Record<string, unknown>>(`/api/ledger/dlq/${dlqId}/replay/`, {
    method: "POST",
    body: JSON.stringify({}),
  });

export const evaluateBuilderGuard = (payload: Record<string, number>) =>
  apiFetch<Record<string, unknown>>("/api/credit/builder-guard/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const evaluatePreQual = (payload: Record<string, unknown>) =>
  apiFetch<Record<string, unknown>>("/api/credit/prequal/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const evaluateCalculator = (payload: {
  principal_dollars: number;
  annual_rate_pct: number;
  tenure_years: number;
}) =>
  apiFetch<{
    principal_dollars: number;
    annual_rate_pct: number;
    tenure_months: number;
    monthly_emi_dollars: number;
    total_repayment_dollars: number;
    total_interest_dollars: number;
    bright_live_js_monthly_emi_dollars: number;
    live_js_bug_detected: boolean;
  }>("/api/credit/calculator/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const fetchAuditReport = () =>
  apiFetch<{
    audited_at: string;
    target_domain: string;
    findings_count: number;
    findings: Array<{
      id: string;
      severity: string;
      surface: string;
      title: string;
      observed_behavior: string;
      business_impact: string;
    }>;
  }>("/api/credit/audit-report/");

export const trackVisitEvent = async (payload: {
  ref_tag: string;
  session_id: string;
  event_name: string;
  path: string;
  metadata?: Record<string, unknown>;
}) => {
  try {
    await fetch(`${API_BASE}/api/ledger/track/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Telemetry must never interrupt UI interactions
  }
};

export interface TelemetryByRef {
  ref_tag: string;
  events: number;
  unique_sessions: number;
  page_views: number;
  heartbeats: number;
  last_seen_at: string | null;
  human_events: number;
  human_sessions: number;
  human_heartbeats: number;
  human_last_seen_at: string | null;
  bot_sessions: number;
}

export interface TelemetryRecentEvent {
  ref_tag: string;
  session_id: string;
  event_name: string;
  path: string;
  metadata: Record<string, unknown>;
  country_hint: string;
  user_agent: string;
  is_bot: boolean;
  created_at: string;
}

export interface TelemetrySummary {
  total_events: number;
  unique_sessions: number;
  human_total_events: number;
  human_unique_sessions: number;
  bot_events_count: number;
  by_ref: TelemetryByRef[];
  events_by_type: Array<{ event_name: string; count: number }>;
  recent_events: TelemetryRecentEvent[];
}

export const fetchTelemetrySummary = (
  adminKey: string,
  refFilter?: string,
  hideBots: boolean = true
) => {
  const params = new URLSearchParams();
  if (refFilter) params.set("ref", refFilter);
  if (hideBots) params.set("hide_bots", "true");
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<TelemetrySummary>(`/api/ledger/telemetry/${qs}`, {
    headers: { "X-Telemetry-Key": adminKey },
  });
};

export const clearTelemetryEvents = (
  adminKey: string,
  refFilter?: string,
  botsOnly?: boolean
) => {
  const params = new URLSearchParams();
  if (botsOnly) params.set("bots", "true");
  else if (refFilter) params.set("ref", refFilter);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<{ deleted_events: number; ref_tag: string }>(
    `/api/ledger/telemetry/${qs}`,
    {
      method: "DELETE",
      headers: { "X-Telemetry-Key": adminKey },
    }
  );
};
