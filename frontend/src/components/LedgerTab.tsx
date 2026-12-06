"use client";

import React, { useEffect, useState } from "react";
import {
  LedgerCloneIcon,
  PixelArrowIcon,
  PulseSyncIcon,
  VaultCheckIcon,
} from "@/components/CustomIcons";
import {
  CustomerProfile,
  LedgerOverview,
  executeAchSweep,
  fetchLedgerOverview,
  formatUsd,
  replayDlq,
  simulateWebhook,
} from "@/lib/api";
import { trackEvent } from "@/lib/tracker";

interface Props {
  customer: CustomerProfile;
  onLedgerChanged: () => Promise<void>;
}

export default function LedgerTab({ customer, onLedgerChanged }: Props) {
  const [overview, setOverview] = useState<LedgerOverview | null>(null);
  const [amountDollars, setAmountDollars] = useState(55);
  const [idemKey, setIdemKey] = useState(
    `sweep-${customer.external_ref}-${Date.now()}`
  );
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const loadOverview = async () => {
    const data = await fetchLedgerOverview();
    setOverview(data);
  };

  useEffect(() => {
    setIdemKey(`sweep-${customer.external_ref}-${Date.now()}`);
    void loadOverview();
  }, [customer.external_ref]);

  const runSweep = async (bypassGuardrail: boolean, reuseKey: boolean) => {
    setBusy(true);
    try {
      const key = reuseKey
        ? idemKey
        : `sweep-${customer.external_ref}-${Date.now()}`;
      if (!reuseKey) setIdemKey(key);
      const res = await executeAchSweep(
        {
          customer_ref: customer.external_ref,
          amount_cents: Math.round(amountDollars * 100),
          bypass_guardrail: bypassGuardrail,
          settle_immediately: false,
        },
        key
      );
      setLastResult(res);
      trackEvent("ach_sweep", "/ledger", {
        bypassGuardrail,
        reuseKey,
        state: String(res.state),
      });
      await loadOverview();
      await onLedgerChanged();
    } finally {
      setBusy(false);
    }
  };

  const injectWebhookFailure = async (
    eventType: string,
    transferId: string | null
  ) => {
    setBusy(true);
    try {
      await simulateWebhook({
        event_id: `evt-${Date.now()}`,
        event_type: eventType,
        transfer_id: transferId,
        customer_ref: customer.external_ref,
        simulate_transient_failure: true,
      });
      await loadOverview();
      await onLedgerChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleReplayDlq = async (dlqId: string) => {
    setBusy(true);
    try {
      await replayDlq(dlqId);
      await loadOverview();
      await onLedgerChanged();
    } finally {
      setBusy(false);
    }
  };

  const latestTransfer = overview?.transfers.find(
    (t) => t.customer_ref === customer.external_ref
  );

  return (
    <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
      {/* Left: Clean Actions */}
      <div className="space-y-6 lg:col-span-5">
        <div>
          <h2 className="bright-gradient-text text-4xl font-semibold tracking-[-0.025em]">
            Double-Entry Money Ledger.
          </h2>
          <p className="mt-2 text-sm text-[#5c626e]">
            Every dollar moved writes two opposite accounting lines (Debit from
            Checking, Credit to Bright Stash) so money can never appear or
            vanish, and double-tapping never charges twice.
          </p>
        </div>

        <div className="space-y-4 rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-6">
          <div className="grid grid-cols-2 gap-3">
            <label className="rounded-2xl border border-[#e5e7eb] bg-white p-3.5">
              <span className="text-[11px] text-[#787f88]">Pull Amount ($)</span>
              <input
                type="number"
                min={5}
                max={2000}
                value={amountDollars}
                onChange={(e) => setAmountDollars(Number(e.target.value))}
                className="mt-0.5 w-full text-lg font-bold outline-none"
              />
            </label>
            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-3.5">
              <span className="text-[11px] text-[#787f88]">Bookkeeping Check</span>
              <p className="mt-1 flex items-center gap-1 text-sm font-bold text-[#15a450]">
                <VaultCheckIcon className="h-4 w-4" />
                {overview?.ledger_zero_sum_verified ? "Credits = Debits" : "..."}
              </p>
            </div>
          </div>

          <button
            onClick={() => void runSweep(false, false)}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0e1e14] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#104023] disabled:opacity-50"
          >
            1. Pull Money With Safety Guard
            <PixelArrowIcon className="h-4 w-4" />
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => void runSweep(false, true)}
              disabled={busy}
              className="inline-flex flex-col items-center justify-center rounded-xl border border-[#e5e7eb] bg-white px-3 py-2.5 text-center hover:bg-[#f4f5f8]"
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0e1e14]">
                <LedgerCloneIcon className="h-3.5 w-3.5 text-[#15a450]" />
                2. Simulate Glitch Retry
              </span>
              <span className="text-[10px] text-[#787f88]">Reuses lock key ($0 extra pull)</span>
            </button>
            <button
              onClick={() => void runSweep(true, false)}
              disabled={busy}
              className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-center hover:bg-red-100"
            >
              <span className="text-xs font-semibold text-[#da3a3a]">
                3. Force Pull (Skip Guard)
              </span>
              <span className="text-[10px] text-[#da3a3a]/80">Watch bank bounce &amp; reverse</span>
            </button>
          </div>

          {lastResult && (
            <div className="space-y-2 rounded-2xl bg-[#effaf3] p-4 text-xs text-[#104023]">
              <div className="font-bold">
                {String(lastResult.state)} ({lastResult.idempotent_replay ? "Blocked Duplicate Retry!" : "New Ledger Entry"})
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/90 p-2.5 text-center text-[11px]">
                <div>
                  <span className="block text-[#787f88]">Checking Debit</span>
                  <strong className="text-[#da3a3a]">
                    -{formatUsd(Number(lastResult.approved_amount_cents || 0))}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#787f88]">Stash Credit</span>
                  <strong className="text-[#15a450]">
                    +{formatUsd(Number(lastResult.approved_amount_cents || 0))}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#787f88]">Total Stash Now</span>
                  <strong className="text-[#0e1e14]">
                    {formatUsd(Number(lastResult.stash_balance_cents || 0))}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Clean DLQ + Ledger Stream */}
      <div className="space-y-6 lg:col-span-7">
        <div className="bright-mesh-tile rounded-[32px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#0e1e14]">
                Missed Bank Alerts Recovery (Dead-Letter Queue)
              </h3>
              <p className="text-xs text-[#5c626e]">
                If a bank webhook fails during an outage, we save it here instead
                of dropping it, then replay it safely later.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() =>
                  void injectWebhookFailure(
                    "ACH.SETTLED",
                    latestTransfer?.id || null
                  )
                }
                disabled={busy || !latestTransfer}
                className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0e1e14] shadow-sm disabled:opacity-40"
              >
                + Drop &ldquo;Settled&rdquo; Alert
              </button>
              <button
                onClick={() =>
                  void injectWebhookFailure("PLAID.ITEM_LOGIN_REQUIRED", null)
                }
                disabled={busy}
                className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#da3a3a] shadow-sm disabled:opacity-40"
              >
                + Drop &ldquo;Login Expired&rdquo;
              </button>
            </div>
          </div>

          <div className="mt-4 max-h-44 space-y-2 overflow-y-auto">
            {overview?.webhook_events.length === 0 ? (
              <p className="rounded-2xl bg-white/80 p-4 text-center text-xs text-[#5c626e]">
                No failed webhooks yet.
              </p>
            ) : (
              overview?.webhook_events.map((evt) => (
                <div
                  key={evt.id}
                  className="flex items-center justify-between rounded-2xl bg-white/95 px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#0e1e14]">
                      {evt.event_type}
                    </span>
                    <span className="ml-2 text-[#787f88]">{evt.status}</span>
                  </div>
                  {evt.status === "DEAD_LETTERED" && (
                    <button
                      onClick={() => void handleReplayDlq(evt.id)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0e1e14] px-3 py-1.5 font-semibold text-white"
                    >
                      <PulseSyncIcon className="h-3 w-3" />
                      Replay
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-[28px] border border-[#eceef2] bg-white p-6">
          <h3 className="text-base font-semibold text-[#0e1e14]">
            Recent Transfers
          </h3>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
            {overview?.transfers.slice(0, 6).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-2xl bg-[#f7f8fb] px-4 py-3 text-xs"
              >
                <span className="font-semibold text-[#0e1e14]">
                  {t.customer_name || t.customer_ref} • {formatUsd(t.approved_amount_cents)}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    t.state.includes("RETURNED")
                      ? "bg-red-100 text-[#da3a3a]"
                      : t.state === "SETTLED"
                      ? "bg-[#e3f1e7] text-[#15a450]"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {t.state}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
