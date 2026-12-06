"use client";

import React, { useEffect, useState } from "react";
import { VaultCheckIcon } from "@/components/CustomIcons";
import { SpotlightGlassCard } from "@/components/MotionPrimitives";
import {
  CustomerProfile,
  evaluateBuilderGuard,
  evaluateCalculator,
  evaluatePreQual,
  formatUsd,
} from "@/lib/api";

interface Props {
  customer: CustomerProfile;
}

export default function CreditAndPreQualTab({ customer }: Props) {
  const [limitDollars, setLimitDollars] = useState(50);
  const [balanceDollars, setBalanceDollars] = useState(18);
  const [daysToClose, setDaysToClose] = useState(3);
  const [builderRes, setBuilderRes] = useState<Record<string, unknown> | null>(
    null
  );
  const [prequalRes, setPrequalRes] = useState<Record<string, unknown> | null>(
    null
  );

  const [principal, setPrincipal] = useState(10000);
  const [apr, setApr] = useState(0);
  const [years, setYears] = useState(2);
  const [calcRes, setCalcRes] = useState<{
    monthly_emi_dollars: number;
    bright_live_js_monthly_emi_dollars: number;
    live_js_bug_detected: boolean;
  } | null>(null);

  useEffect(() => {
    void evaluateBuilderGuard({
      credit_limit_cents: limitDollars * 100,
      current_balance_cents: balanceDollars * 100,
      pending_draws_cents: 0,
      days_to_statement_close: daysToClose,
      ach_settlement_days: 2,
      target_utilization_pct: 9.0,
    }).then(setBuilderRes);
  }, [limitDollars, balanceDollars, daysToClose]);

  useEffect(() => {
    void evaluatePreQual({
      monthly_income_cents: customer.monthly_income_cents,
      monthly_debt_payments_cents: customer.monthly_debt_payments_cents,
      rolling_30d_net_cents: customer.rolling_30d_net_cents,
      nsf_count_90d: customer.nsf_count_90d,
      credit_score_est: customer.credit_score_est,
      cards: customer.card_balances_json,
    }).then(setPrequalRes);
  }, [customer]);

  useEffect(() => {
    void evaluateCalculator({
      principal_dollars: principal,
      annual_rate_pct: apr,
      tenure_years: years,
    }).then(setCalcRes);
  }, [principal, apr, years]);

  const offerLadder =
    (prequalRes?.offer_ladder as Array<Record<string, unknown>>) || [];

  return (
    <section className="space-y-10">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Metro 2 Bright Builder */}
        <SpotlightGlassCard className="bright-mesh-tile rounded-[32px] p-8 lg:col-span-6">
          <h2 className="bright-gradient-text text-3xl font-semibold tracking-[-0.02em]">
            Build credit history safely.
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c626e]">
            Bright Builder gives users a small secured line (often $50). Even
            spending $18 looks like 36% debt when credit bureaus check on
            statement close day. BrightGuard auto-pays early (2 days ahead for
            bank clearing) so bureaus only ever see &le; 9%.
          </p>

          <div className="mt-5 grid grid-cols-3 gap-3">
            <label className="rounded-2xl bg-white/95 p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Card Limit ($)</span>
              <span className="block text-[10px] text-[#959aa5]">e.g. $50 deposit</span>
              <input
                type="number"
                min={30}
                max={1000}
                value={limitDollars}
                onChange={(e) => setLimitDollars(Number(e.target.value))}
                className="mt-0.5 w-full bg-transparent text-base font-bold outline-none"
              />
            </label>
            <label className="rounded-2xl bg-white/95 p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Spent ($)</span>
              <span className="block text-[10px] text-[#959aa5]">Current balance</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={balanceDollars}
                onChange={(e) => setBalanceDollars(Number(e.target.value))}
                className="mt-0.5 w-full bg-transparent text-base font-bold outline-none"
              />
            </label>
            <label className="rounded-2xl bg-white/95 p-3">
              <span className="block text-[11px] font-semibold text-[#5c626e]">Days to Close</span>
              <span className="block text-[10px] text-[#959aa5]">Before bureau report</span>
              <input
                type="number"
                min={0}
                max={30}
                value={daysToClose}
                onChange={(e) => setDaysToClose(Number(e.target.value))}
                className="mt-0.5 w-full bg-transparent text-base font-bold outline-none"
              />
            </label>
          </div>

          {builderRes && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-white/95 p-3.5">
                  <p className="text-[11px] text-[#da3a3a]">Without Guard</p>
                  <p className="text-xl font-bold text-[#da3a3a]">
                    {String(builderRes.unprotected_utilization_pct)}%
                  </p>
                </div>
                <div className="rounded-2xl bg-white/95 p-3.5">
                  <p className="text-[11px] text-[#15a450]">Reported to Bureau</p>
                  <p className="text-xl font-bold text-[#15a450]">
                    {String(builderRes.guarded_utilization_pct)}%
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0e1e14] p-3.5 text-white">
                  <p className="text-[11px] text-[#bae8cb]">Auto Pre-Pay</p>
                  <p className="text-xl font-bold text-[#17c95f]">
                    {formatUsd(Number(builderRes.required_prepay_cents || 0))}
                  </p>
                </div>
              </div>
              <p className="rounded-2xl bg-white/90 px-4 py-2.5 text-xs font-medium text-[#0e1e14]">
                {String(builderRes.recommended_action ?? "")} (Avoids{" "}
                <strong className="text-[#15a450]">
                  {String(builderRes.estimated_fico_drop_prevented ?? "0 pts")}
                </strong>{" "}
                score drop)
              </p>
            </div>
          )}
        </SpotlightGlassCard>

        {/* Marketplace Pre-Qual */}
        <div className="rounded-[32px] border border-[#eceef2] bg-white p-8 lg:col-span-6">
          <h2 className="bright-gradient-text text-3xl font-semibold tracking-[-0.02em]">
            Pre-qualified loan matching.
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c626e]">
            Checks Debt-to-Income (DTI {String(prequalRes?.dti_pct ?? "...")}%),
            recent bank bounces, and net interest saved after fees before
            showing partner loan ads.
          </p>
          {prequalRes && (
            <p className="mt-2 rounded-xl bg-[#effaf3] px-3.5 py-2 text-xs font-medium text-[#104023]">
              <strong>Decision:</strong> {String(prequalRes.recommended_route)} ({" "}
              {String(prequalRes.route_reason)} )
            </p>
          )}

          <div className="mt-5 space-y-2.5">
            {offerLadder.map((offer, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-2xl bg-[#f7f8fb] px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full ${
                      offer.eligible_for_handoff
                        ? "bg-[#e3f1e7] text-[#15a450]"
                        : "bg-gray-200 text-gray-400"
                    }`}
                  >
                    <VaultCheckIcon className="h-3 w-3" />
                  </span>
                  <span className="font-semibold text-[#0e1e14]">
                    {String(offer.product)}
                  </span>
                </div>
                <span className="font-bold text-[#15a450]">
                  {String(offer.approval_odds_pct)}% odds
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fixed 0% APR Calculator */}
      <div className="rounded-[32px] border border-[#eceef2] bg-[#fafbfc] p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#0e1e14]">
              Fixed 0% APR Loan Calculator
            </h3>
            <p className="mt-0.5 text-xs text-[#5c626e]">
              Bright&apos;s live web script divides by zero when APR is 0% (showing $0/mo). BrightGuard handles 0% cleanly: Principal / Months.
            </p>
          </div>
          {calcRes?.live_js_bug_detected && (
            <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-[#da3a3a]">
              Live Site Bug: 0% APR Returns $0/mo
            </span>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          <label className="rounded-2xl border border-[#e5e7eb] bg-white p-3.5">
            <span className="text-[11px] text-[#787f88]">Principal ($)</span>
            <input
              type="number"
              min={100}
              max={500000}
              value={principal}
              onChange={(e) => setPrincipal(Number(e.target.value))}
              className="mt-0.5 w-full text-base font-bold outline-none"
            />
          </label>
          <label className="rounded-2xl border border-[#e5e7eb] bg-white p-3.5">
            <span className="text-[11px] text-[#787f88]">APR (%)</span>
            <input
              type="number"
              min={0}
              max={48}
              step={0.1}
              value={apr}
              onChange={(e) => setApr(Number(e.target.value))}
              className="mt-0.5 w-full text-base font-bold outline-none"
            />
          </label>
          <label className="rounded-2xl border border-[#e5e7eb] bg-white p-3.5">
            <span className="text-[11px] text-[#787f88]">Years</span>
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.5}
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="mt-0.5 w-full text-base font-bold outline-none"
            />
          </label>
          <div className="rounded-2xl border border-[#bae8cb] bg-[#effaf3] p-3.5">
            <span className="text-[11px] text-[#15a450]">Fixed EMI</span>
            <p className="mt-0.5 text-lg font-bold text-[#0e1e14]">
              ${calcRes?.monthly_emi_dollars.toFixed(2) ?? "0.00"}/mo
            </p>
          </div>
          <div className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5">
            <span className="text-[11px] text-[#da3a3a]">Live Site JS</span>
            <p className="mt-0.5 text-lg font-bold text-[#da3a3a]">
              ${calcRes?.bright_live_js_monthly_emi_dollars.toFixed(2) ?? "0.00"}
              /mo
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
