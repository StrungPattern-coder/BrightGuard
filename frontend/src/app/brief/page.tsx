"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { trackEvent } from "@/lib/tracker";
import {
  BrandPrismMark,
  PixelArrowIcon,
  PixelSparkMark,
  RiskGateMark,
  VaultCheckIcon,
} from "@/components/CustomIcons";
import {
  AuroraMeshBackdrop,
  BlurReveal,
  SpotlightGlassCard,
} from "@/components/MotionPrimitives";

const PILLARS = [
  {
    number: "01",
    tag: "Safe-to-Pull ML + Selective Sync",
    title: "Stop $35 bank overdrafts without overspending on Plaid API calls",
    problem:
      "Automated sweeps pull small amounts from paycheck-to-paycheck checking accounts. If rent is about to clear or a recent deposit is still pending, the user's bank bounces the debit (NACHA R01 or R09), charges a $35 overdraft fee, and the user cancels their subscription.",
    why: "Checking live Plaid balances before every sweep gets expensive fast. Caching balances in hourly or daily batches saves API fees, but leaves snapshots stale. On top of that, Plaid's Current balance often looks higher than actual Available spendable cash.",
    solution:
      "A gradient-boosted model (HistGradientBoosting + SHAP) scores 48-hour overdraft risk using 10 cash-flow signals before any sweep runs. Clearly safe or clearly risky sweeps are decided instantly for free. Only uncertain middle-band cases trigger a live Plaid balance check.",
    result:
      "73.9% fewer simulated overdrafts (486 down to 127 on 1,200 out-of-time sweeps) while skipping 57.8% of live Plaid API calls (0.8177 ROC-AUC vs 0.7887 static heuristic).",
  },
  {
    number: "02",
    tag: "Double-Entry PostgreSQL Ledger & DLQ",
    title: "Stop duplicate pulls and transfers stuck in Pending",
    problem:
      "Network retries on mobile connections can trigger duplicate charges, while dropped webhooks or expired Plaid OAuth logins (ITEM_LOGIN_REQUIRED) leave ACH transfers stuck in Pending with no clean recovery.",
    why: "Directly updating a mutable account balance column breaks under concurrent requests, and webhook handlers without idempotency keys or a dead-letter queue silently lose settlement or return events.",
    solution:
      "Every movement posts immutable DEBIT and CREDIT rows that strictly sum to zero inside a PostgreSQL transaction using deterministic UUID-ordered SELECT FOR UPDATE locks and an edge X-Idempotency-Key. R01/R09 returns write reversing journal entries, and failed webhooks route to a replayable Dead-Letter Queue (DLQ).",
    result:
      "Zero double-debits on retries, full auditability, and one-click safe recovery for failed settlement or Plaid token-expiry webhooks.",
  },
  {
    number: "03",
    tag: "Metro 2 Bright Builder Guardrail",
    title: "Protect credit-building users from surprise 50 to 75 point score drops",
    problem:
      "Secured credit-builder lines often start with small limits like $50. Spending just $18 puts utilization at 36%, which can trigger sudden credit score drops instead of steady score growth.",
    why: "Credit bureaus receive balances on the monthly statement closing date (not the payment due date) under Metro 2 reporting rules. Crossing 10%, 30%, or 50% utilization on a tiny limit hurts the Amounts Owed factor (30% of FICO).",
    solution:
      "Tracks each tradeline's statement closing date and automatically schedules an ACH pre-payment 2 business days earlier (accounting for T+2 ACH settlement lag) to keep reported utilization at or below 9.0% ($4.50 on a $50 limit).",
    result:
      "Turns small-limit secured credit lines into predictable, low-utilization score builders with zero surprise reporting spikes.",
  },
  {
    number: "04",
    tag: "Cash-Flow Loan Pre-Qual & Live Math Fix",
    title: "Match users to loans they can actually win, and fix 0% APR math",
    problem:
      "Users who click '$10,000 loan offers' and get rejected by third-party lenders lose trust fast. Meanwhile, Bright's live web loan calculator (calculator_logic.js) returns $0/month when APR is 0%.",
    why: "Routing users without checking Debt-to-Income (DTI), recent 90-day NSF bounces, and net interest savings sends unqualified profiles into hard rejections. On the web calculator, 0% interest causes a divide-by-zero NaN that falls back to $0.",
    solution:
      "Evaluates DTI, 90-day NSF count, and 24-month net interest savings (after origination fees) before partner handoff. High-risk users are guided to Bright Builder first, while qualified borrowers see pre-matched offers. Also ships exact 0% APR amortization math.",
    result:
      "Higher partner marketplace conversion, fewer frustrated rejections, and accurate transparent loan math.",
  },
];

export default function BriefPage() {
  useEffect(() => {
    trackEvent("page_view", "/brief");
    const timer = window.setInterval(() => {
      trackEvent("engaged_heartbeat", "/brief");
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen w-full bg-white text-[#0e1e14]">
      {/* Full-Width Hero */}
      <section className="bright-hero-mesh relative w-full overflow-hidden px-5 pb-16 pt-6 sm:px-10 lg:px-16">
        <AuroraMeshBackdrop />

        <motion.header
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="bright-glass-pill relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 rounded-full px-5 py-2.5"
        >
          <Link href="/" className="flex items-center gap-2.5">
            <BrandPrismMark className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight text-[#0e1e14]">
              bright<span className="text-[#15a450]">guard</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 md:flex">
            <Link
              href="/"
              className="text-sm font-medium text-[#1e1f23] transition hover:text-[#15a450]"
            >
              Interactive Workbench
            </Link>
            <span className="text-sm font-semibold text-[#15a450]">
              Problem &amp; Solution
            </span>
          </nav>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0e1e14] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#104023]"
          >
            Try Live App
            <PixelArrowIcon className="h-3.5 w-3.5" />
          </Link>
        </motion.header>

        <div className="relative z-10 mx-auto mt-14 max-w-4xl text-center">
          <BlurReveal delay={0.04}>
            <span className="bright-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-[#0e1e14]">
              <PixelSparkMark className="h-4 w-4" />
              Plain-English Engineering &amp; Product Brief
            </span>
          </BlurReveal>

          <BlurReveal delay={0.12}>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.12] tracking-[-0.025em] text-[#030303] sm:text-6xl">
              What we found, and{" "}
              <span className="bright-gradient-text">how BrightGuard fixes it</span>
            </h1>
          </BlurReveal>

          <BlurReveal delay={0.2}>
            <p className="mx-auto mt-4 max-w-2xl text-base text-[#5c626e] sm:text-lg">
              Four real-world problems gathered from public Bright Money user
              reviews, fintech banking rails, and live site audits, solved end to
              end in Python, Django, PostgreSQL, and ML.
            </p>
          </BlurReveal>
        </div>
      </section>

      {/* Plain-English Breakdown Cards */}
      <main className="mx-auto w-full max-w-6xl space-y-8 px-5 py-14 sm:px-10">
        {PILLARS.map((item, idx) => (
          <SpotlightGlassCard
            key={item.number}
            className="rounded-[32px] border border-[#eceef2] bg-[#fafbfc] p-7 sm:p-10"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0e1e14] font-mono text-xs font-bold text-[#17c95f]">
                  {item.number}
                </span>
                <span className="text-xs font-semibold tracking-wide text-[#15a450] uppercase">
                  {item.tag}
                </span>
              </div>
              <RiskGateMark className="h-5 w-5" />
            </div>

            <h2 className="bright-gradient-text mt-4 text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
              {item.title}
            </h2>

            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="rounded-2xl border border-[#eceef2] bg-white p-5">
                <p className="text-xs font-bold tracking-wider text-[#da3a3a] uppercase">
                  1. The Problem
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#5c626e]">
                  {item.problem}
                </p>
              </div>

              <div className="rounded-2xl border border-[#eceef2] bg-white p-5">
                <p className="text-xs font-bold tracking-wider text-[#0e1e14] uppercase">
                  2. Why It Happens
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#5c626e]">
                  {item.why}
                </p>
              </div>

              <div className="rounded-2xl border border-[#bae8cb] bg-[#f3fbf6] p-5">
                <p className="text-xs font-bold tracking-wider text-[#15a450] uppercase">
                  3. How BrightGuard Solves It
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#0e1e14]">
                  {item.solution}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2.5 rounded-2xl bg-[#0e1e14] px-5 py-3.5 text-xs font-medium text-white">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#17c95f] text-[#0e1e14]">
                <VaultCheckIcon className="h-3 w-3" />
              </span>
              <span>
                <strong className="text-[#17c95f]">Outcome #{idx + 1}:</strong>{" "}
                {item.result}
              </span>
            </div>
          </SpotlightGlassCard>
        ))}

        {/* Honest Business Impact Summary */}
        <section className="bright-mesh-tile rounded-[32px] p-8 sm:p-10">
          <h2 className="bright-gradient-text text-3xl font-semibold tracking-[-0.02em]">
            Why this matters for Bright Money&apos;s business
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#5c626e]">
            In consumer fintech, trust and unit economics move together. Stopping
            avoidable $35 overdrafts and sudden credit-score drops protects $97/year
            subscription retention, selective Plaid refreshing preserves aggregator
            margins, and cash-flow pre-qualification lifts funded partner loan
            conversions without burning user trust.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-white/95 p-5">
              <p className="text-2xl font-bold text-[#0e1e14]">Lower Churn</p>
              <p className="mt-1 text-xs text-[#5c626e]">
                Retains $97/yr subscribers by stopping blind NSF sweeps and
                surprise Metro 2 score dips.
              </p>
            </div>
            <div className="rounded-2xl bg-white/95 p-5">
              <p className="text-2xl font-bold text-[#15a450]">57.8% Saved</p>
              <p className="mt-1 text-xs text-[#5c626e]">
                Out-of-time backtested Plaid live-balance call reduction by refreshing only
                uncertain risk bands.
              </p>
            </div>
            <div className="rounded-2xl bg-white/95 p-5">
              <p className="text-2xl font-bold text-[#0e1e14]">Higher Yield</p>
              <p className="mt-1 text-xs text-[#5c626e]">
                Routes qualified borrowers to partner loans and repairs risky
                profiles via Bright Builder first.
              </p>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
            <p className="text-[11px] text-[#787f88]">
              Note: Backtest metrics reflect our 6,000-episode sequential ACH
              simulation (1,200 out-of-time holdout with unobserved intraday shock noise).
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-[#0e1e14] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#104023]"
            >
              Explore Interactive Engine
              <PixelArrowIcon className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* Concise Builder Intro (No Email/Phone PII) */}
        <section className="rounded-[32px] border border-[#eceef2] bg-[#fafbfc] p-7 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-semibold tracking-[0.16em] text-[#15a450] uppercase">
                BUILT BY
              </span>
              <h2 className="mt-1 text-2xl font-semibold text-[#0e1e14]">
                Sriram Kommalapudi • PICT Pune (&apos;27)
              </h2>
              <p className="mt-1 text-sm text-[#5c626e]">
                Former Mastercard Intern • Meta x PyTorch x Hugging Face OpenEnv Hackathon Finalist • IEEE ICoEIT &apos;25 Author • PICT EDC Secretary &amp; Finance Head
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href="https://sriram-kommalapudi-portfolio.vercel.app"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-[#0e1e14] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#104023]"
              >
                Portfolio
              </a>
              <a
                href="https://github.com/StrungPattern-coder/BrightGuard"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-xs font-semibold text-[#0e1e14] transition hover:bg-[#f4f5f8]"
              >
                GitHub Repo
              </a>
              <a
                href="https://linkedin.com/in/sriram-kommalapudi"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-xs font-semibold text-[#0e1e14] transition hover:bg-[#f4f5f8]"
              >
                LinkedIn
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#eceef2] px-5 py-8 text-xs text-[#787f88] sm:px-10">
        <div>
          <p className="font-semibold text-[#0e1e14]">
            &copy; 2026 Sriram Kommalapudi • PICT Computer Engineering &apos;27
          </p>
          <p className="mt-0.5">
            Independent engineering prototype. Not affiliated with Bright Capital Inc.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5 font-medium text-[#0e1e14]">
          <a
            href="https://sriram-kommalapudi-portfolio.vercel.app"
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#15a450]"
          >
            Portfolio
          </a>
          <a
            href="https://github.com/StrungPattern-coder"
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#15a450]"
          >
            GitHub
          </a>
          <a
            href="https://linkedin.com/in/sriram-kommalapudi"
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#15a450]"
          >
            LinkedIn
          </a>
        </div>
      </footer>
    </div>
  );
}
