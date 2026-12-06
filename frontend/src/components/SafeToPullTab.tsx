"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  PixelArrowIcon,
  PulseSyncIcon,
  VaultCheckIcon,
} from "@/components/CustomIcons";
import { AnimatedDollar, SpotlightGlassCard } from "@/components/MotionPrimitives";
import {
  CustomerProfile,
  RiskEvaluation,
  refreshPlaidSnapshot,
} from "@/lib/api";

interface Props {
  customer: CustomerProfile;
  evalResult: RiskEvaluation | null;
  requestedDollars: number;
  setRequestedDollars: (v: number) => void;
  availDollars: number;
  setAvailDollars: (v: number) => void;
  currentDollars: number;
  setCurrentDollars: (v: number) => void;
  billsDollars: number;
  setBillsDollars: (v: number) => void;
  stalenessHrs: number;
  setStalenessHrs: (v: number) => void;
  tokenExpired: boolean;
  setTokenExpired: (v: boolean) => void;
  loading: boolean;
  onCustomerUpdated: () => Promise<void>;
}

export default function SafeToPullTab({
  customer,
  evalResult,
  requestedDollars,
  setRequestedDollars,
  availDollars,
  setAvailDollars,
  currentDollars,
  setCurrentDollars,
  billsDollars,
  setBillsDollars,
  stalenessHrs,
  setStalenessHrs,
  tokenExpired,
  setTokenExpired,
  loading,
  onCustomerUpdated,
}: Props) {
  const [refreshingPlaid, setRefreshingPlaid] = useState(false);

  const handlePlaidRefresh = async () => {
    setRefreshingPlaid(true);
    try {
      await refreshPlaidSnapshot(customer.external_ref);
      await onCustomerUpdated();
    } finally {
      setRefreshingPlaid(false);
    }
  };

  return (
    <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
      {/* Left Visual Card */}
      <SpotlightGlassCard className="bright-mesh-tile rounded-[32px] p-8 sm:p-10 lg:col-span-6">
        <div className="mx-auto max-w-md rounded-3xl bg-white/95 p-6 shadow-[0_24px_60px_rgba(14,30,20,0.08)]">
          <div className="rounded-t-2xl bg-[#15a450] py-2 text-center text-[11px] font-bold tracking-[0.14em] text-white uppercase">
            Recommended Safe Sweep
          </div>
          <div className="rounded-b-2xl border border-t-0 border-[#e3f1e7] bg-gradient-to-b from-[#f3fbf6] to-white px-6 py-8 text-center">
            <p className="text-5xl font-bold tracking-tight text-[#0e1e14]">
              <AnimatedDollar cents={evalResult?.safe_to_sweep_max_cents ?? 0} />
            </p>
            <p className="mt-2 text-xs font-medium text-[#5c626e]">
              Risk{" "}
              <span
                className={
                  (evalResult?.overdraft_probability ?? 0) >= 0.4
                    ? "font-bold text-[#da3a3a]"
                    : "font-bold text-[#15a450]"
                }
              >
                {evalResult
                  ? `${(evalResult.overdraft_probability * 100).toFixed(1)}%`
                  : "..."}
              </span>{" "}
              • {evalResult?.decision ?? "..."}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-[#f7f8fb] p-3">
              <p className="text-[11px] text-[#787f88]">Available</p>
              <p className="mt-0.5 text-base font-bold text-[#0e1e14]">
                ${availDollars}
              </p>
            </div>
            <div className="rounded-2xl bg-[#f7f8fb] p-3">
              <p className="text-[11px] text-[#787f88]">48h Bills</p>
              <p className="mt-0.5 text-base font-bold text-[#0e1e14]">
                ${billsDollars}
              </p>
            </div>
            <div className="rounded-2xl bg-[#effaf3] p-3">
              <p className="text-[11px] text-[#15a450]">Live Sync</p>
              <p className="mt-0.5 text-sm font-bold text-[#0e1e14]">
                {evalResult?.selective_plaid_refresh_needed
                  ? "Required"
                  : "Skipped"}
              </p>
            </div>
          </div>

          {evalResult?.execution_authority && (
            <div className="mt-4 rounded-2xl bg-[#0e1e14] p-4 text-left text-xs text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#bae8cb]">
                  Execution Authority Gate
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    evalResult.execution_authority.tier === "AUTO_EXECUTE"
                      ? "bg-[#17c95f] text-[#0e1e14]"
                      : evalResult.execution_authority.tier === "SELECTIVE_CONFIRM"
                      ? "bg-[#ffc42c] text-[#0e1e14]"
                      : "bg-[#da3a3a] text-white"
                  }`}
                >
                  {evalResult.execution_authority.tier}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-gray-300">
                {evalResult.execution_authority.policy_note}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2 text-[10px] font-semibold text-[#bae8cb]">
                <span>Ambiguity: {evalResult.execution_authority.ambiguity}</span>
                <span>•</span>
                <span>Verify: {evalResult.execution_authority.verifiability}</span>
              </div>
            </div>
          )}
        </div>
      </SpotlightGlassCard>

      {/* Right Clean Controls */}
      <div className="space-y-5 lg:col-span-6">
        <div>
          <h2 className="bright-gradient-text text-4xl font-semibold tracking-[-0.025em] sm:text-5xl">
            Zero blind overdrafts.
          </h2>
          <p className="mt-2 text-sm text-[#5c626e]">
            Before pulling money from a user&apos;s bank, our ML model checks if
            rent, upcoming bills, or an uncleared deposit could make their
            account go negative in the next 48 hours.
          </p>
        </div>

        {/* 1-Click Scenario Presets so anyone can test in seconds */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-[#787f88] uppercase">
            Quick Demos:
          </span>
          <button
            type="button"
            onClick={() => {
              setCurrentDollars(420);
              setAvailDollars(420);
              setBillsDollars(60);
              setStalenessHrs(2);
              setRequestedDollars(45);
              setTokenExpired(false);
            }}
            className="rounded-full bg-[#effaf3] px-3 py-1 text-xs font-semibold text-[#15a450] transition hover:bg-[#e3f1e7]"
          >
            1. Safe Payday
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrentDollars(420);
              setAvailDollars(95);
              setBillsDollars(40);
              setStalenessHrs(8);
              setRequestedDollars(65);
              setTokenExpired(false);
            }}
            className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
          >
            2. Pending Check Trap (R09)
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrentDollars(195);
              setAvailDollars(165);
              setBillsDollars(140);
              setStalenessHrs(22);
              setRequestedDollars(55);
              setTokenExpired(false);
            }}
            className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-[#da3a3a] transition hover:bg-red-100"
          >
            3. Rent Due Tomorrow
          </button>
        </div>

        <div className="space-y-4 rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-6">
          <div>
            <div className="mb-2 flex items-center justify-between text-sm font-semibold">
              <span>Amount Bright wants to pull</span>
              <span className="text-[#15a450]">${requestedDollars}</span>
            </div>
            <input
              id="sweep-amount-range"
              name="sweep_amount_range"
              type="range"
              min={15}
              max={200}
              step={5}
              value={requestedDollars}
              onChange={(e) => setRequestedDollars(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label htmlFor="plaid-current-input" className="rounded-2xl border border-[#e5e7eb] bg-white p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Bank Total ($)</span>
              <span className="block text-[10px] text-[#959aa5]">Incl. pending</span>
              <input
                id="plaid-current-input"
                name="plaid_current_dollars"
                type="number"
                value={currentDollars}
                onChange={(e) => setCurrentDollars(Number(e.target.value))}
                className="mt-1 w-full text-base font-bold outline-none"
              />
            </label>
            <label htmlFor="plaid-available-input" className="rounded-2xl border border-[#e5e7eb] bg-white p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Spendable ($)</span>
              <span className="block text-[10px] text-[#959aa5]">Cleared cash</span>
              <input
                id="plaid-available-input"
                name="plaid_available_dollars"
                type="number"
                value={availDollars}
                onChange={(e) => setAvailDollars(Number(e.target.value))}
                className="mt-1 w-full text-base font-bold outline-none"
              />
            </label>
            <label htmlFor="fixed-bills-input" className="rounded-2xl border border-[#e5e7eb] bg-white p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">48h Bills ($)</span>
              <span className="block text-[10px] text-[#959aa5]">Rent / utilities</span>
              <input
                id="fixed-bills-input"
                name="fixed_bills_dollars"
                type="number"
                min={0}
                value={billsDollars}
                onChange={(e) => setBillsDollars(Number(e.target.value))}
                className="mt-1 w-full text-base font-bold outline-none"
              />
            </label>
            <label htmlFor="snapshot-age-input" className="rounded-2xl border border-[#e5e7eb] bg-white p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Data Age (h)</span>
              <span className="block text-[10px] text-[#959aa5]">Since last sync</span>
              <input
                id="snapshot-age-input"
                name="snapshot_age_hours"
                type="number"
                min={0}
                max={72}
                step={0.5}
                value={stalenessHrs}
                onChange={(e) => setStalenessHrs(Number(e.target.value))}
                className="mt-1 w-full text-base font-bold outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label htmlFor="token-expired-checkbox" className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#5c626e]">
              <input
                id="token-expired-checkbox"
                name="token_expired"
                type="checkbox"
                checked={tokenExpired}
                onChange={(e) => setTokenExpired(e.target.checked)}
                className="h-4 w-4 accent-[#17c95f]"
              />
              Bank login expired (needs re-auth)
            </label>
            <button
              onClick={handlePlaidRefresh}
              disabled={refreshingPlaid}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0e1e14] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#104023] disabled:opacity-50"
            >
              <PulseSyncIcon
                className={`h-3.5 w-3.5 ${refreshingPlaid ? "animate-spin" : ""}`}
              />
              Fetch Fresh Bank Balance
              <PixelArrowIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Plain-English SHAP Drivers */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold tracking-wide text-[#787f88] uppercase">
            Top 3 reasons behind this score ({loading ? "updating..." : "live SHAP math"})
          </p>
          {evalResult?.shap_attributions.slice(0, 3).map((attr, idx) => (
            <motion.div
              key={attr.feature}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.06 }}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f8fb] px-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                    attr.direction === "INCREASES_RISK"
                      ? "bg-red-50 text-[#da3a3a]"
                      : "bg-[#e3f1e7] text-[#15a450]"
                  }`}
                >
                  <VaultCheckIcon className="h-3.5 w-3.5" />
                </span>
                <span className="font-medium text-[#1e1f23]">{attr.label}</span>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  attr.direction === "INCREASES_RISK"
                    ? "bg-red-100 text-[#da3a3a]"
                    : "bg-[#e3f1e7] text-[#15a450]"
                }`}
              >
                {attr.direction === "INCREASES_RISK" ? "Raises Risk" : "Protects"} (
                {attr.shap_impact > 0 ? "+" : ""}
                {attr.shap_impact.toFixed(2)})
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
