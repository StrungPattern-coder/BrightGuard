"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  BrandPrismMark,
  PixelArrowIcon,
  PixelSparkMark,
  RadarLensIcon,
  RiskGateMark,
} from "@/components/CustomIcons";
import CreditAndPreQualTab from "@/components/CreditAndPreQualTab";
import LedgerTab from "@/components/LedgerTab";
import LiveAuditTab from "@/components/LiveAuditTab";
import {
  AnimatedDollar,
  AuroraMeshBackdrop,
  BlurReveal,
  SpringTabPills,
  TiltPhoneCard,
} from "@/components/MotionPrimitives";
import SafeToPullTab from "@/components/SafeToPullTab";
import {
  CustomerProfile,
  ModelMetrics,
  RiskEvaluation,
  createRandomCustomer,
  deleteCustomCustomer,
  evaluateRisk,
  fetchCustomers,
  fetchModelMetrics,
  formatUsd,
} from "@/lib/api";
import { trackEvent } from "@/lib/tracker";

type TabId = "risk" | "ledger" | "credit" | "audit";

export default function HomePage() {
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [selectedRef, setSelectedRef] = useState<string>("carlos_r09_gig");
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("risk");
  const [error, setError] = useState<string | null>(null);

  const [requestedDollars, setRequestedDollars] = useState(55);
  const [availDollars, setAvailDollars] = useState(165);
  const [currentDollars, setCurrentDollars] = useState(195);
  const [billsDollars, setBillsDollars] = useState(140);
  const [stalenessHrs, setStalenessHrs] = useState(22);
  const [tokenExpired, setTokenExpired] = useState(false);
  const [evalResult, setEvalResult] = useState<RiskEvaluation | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [heroPrompt, setHeroPrompt] = useState("");

  const loadAll = async () => {
    try {
      setError(null);
      const [custRes, metricsRes] = await Promise.all([
        fetchCustomers(),
        fetchModelMetrics(),
      ]);
      setCustomers(custRes.customers);
      setMetrics(metricsRes);
      if (
        custRes.customers.length > 0 &&
        !custRes.customers.some((c) => c.external_ref === selectedRef)
      ) {
        setSelectedRef(custRes.customers[0].external_ref);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to connect to Django API"
      );
    }
  };

  useEffect(() => {
    void loadAll();
    trackEvent("page_view", "/");
    const timer = window.setInterval(() => {
      trackEvent("engaged_heartbeat", "/", { tab: activeTab });
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedCustomer = customers.find(
    (c) => c.external_ref === selectedRef
  );

  useEffect(() => {
    if (!selectedCustomer) return;
    setAvailDollars(Math.round(selectedCustomer.plaid_available_cents / 100));
    setCurrentDollars(Math.round(selectedCustomer.plaid_current_cents / 100));
    setBillsDollars(
      Math.round(selectedCustomer.upcoming_fixed_bills_48h_cents / 100)
    );
    setStalenessHrs(selectedCustomer.plaid_last_sync_hours_ago);
    setTokenExpired(
      selectedCustomer.plaid_item_status === "ITEM_LOGIN_REQUIRED"
    );
  }, [selectedCustomer]);

  useEffect(() => {
    if (!selectedCustomer) return;
    let active = true;
    setEvalLoading(true);
    void evaluateRisk({
      customer_ref: selectedCustomer.external_ref,
      requested_amount_cents: Math.round(requestedDollars * 100),
      plaid_current_cents: Math.round(currentDollars * 100),
      plaid_available_cents: Math.round(availDollars * 100),
      upcoming_fixed_bills_48h_cents: Math.round(billsDollars * 100),
      plaid_last_sync_hours_ago: stalenessHrs,
      plaid_item_status: tokenExpired ? "ITEM_LOGIN_REQUIRED" : "HEALTHY",
    })
      .then((res) => {
        if (active) setEvalResult(res);
      })
      .finally(() => {
        if (active) setEvalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    selectedCustomer,
    requestedDollars,
    availDollars,
    currentDollars,
    billsDollars,
    stalenessHrs,
    tokenExpired,
  ]);

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = heroPrompt.toLowerCase();
    if (q.includes("r09") || q.includes("carlos")) {
      setSelectedRef("carlos_r09_gig");
      setActiveTab("risk");
    } else if (q.includes("ledger") || q.includes("dlq") || q.includes("ach")) {
      setActiveTab("ledger");
    } else if (q.includes("builder") || q.includes("0%") || q.includes("loan")) {
      setActiveTab("credit");
    } else if (q.includes("audit") || q.includes("bug")) {
      setActiveTab("audit");
    }
  };

  const handleAddRandomCustomer = async () => {
    setAddingCustomer(true);
    try {
      const res = await createRandomCustomer();
      await loadAll();
      setSelectedRef(res.customer.external_ref);
      trackEvent("random_customer_created", "/", {
        customer_name: res.customer.full_name,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to add test customer"
      );
    } finally {
      setAddingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (customerRef: string) => {
    try {
      await deleteCustomCustomer(customerRef);
      if (selectedRef === customerRef) {
        setSelectedRef("carlos_r09_gig");
      }
      await loadAll();
      trackEvent("random_customer_deleted", "/", { customer_ref: customerRef });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete test customer"
      );
    }
  };

  const navTabs: Array<{ id: TabId; label: string }> = [
    { id: "risk", label: "Safe-to-Pull" },
    { id: "ledger", label: "ACH Ledger" },
    { id: "credit", label: "Builder & Loans" },
    { id: "audit", label: "Live Audit" },
  ];

  return (
    <div className="min-h-screen w-full bg-white text-[#0e1e14]">
      {/* Full-Viewport Fluid Aurora & Glassmorphic Hero */}
      <section className="bright-hero-mesh relative w-full overflow-hidden px-5 pb-16 pt-6 sm:px-10 lg:px-16">
        <AuroraMeshBackdrop />

        {/* Floating Frosted Glass Pill Navbar */}
        <motion.header
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="bright-glass-pill relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 rounded-full px-5 py-2.5"
        >
          <button
            onClick={() => setActiveTab("risk")}
            className="flex items-center gap-2.5"
          >
            <BrandPrismMark className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight text-[#0e1e14]">
              bright<span className="text-[#15a450]">guard</span>
            </span>
          </button>

          <nav className="hidden items-center gap-7 md:flex">
            {navTabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`relative text-sm font-medium transition ${
                  activeTab === t.id
                    ? "font-semibold text-[#15a450]"
                    : "text-[#1e1f23] hover:text-[#15a450]"
                }`}
              >
                {t.label}
              </button>
            ))}
            <Link
              href="/brief"
              className="rounded-full bg-[#effaf3] px-3 py-1 text-xs font-semibold text-[#15a450] transition hover:bg-[#e3f1e7]"
            >
              Problem &amp; Solution
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/brief"
              className="rounded-xl border border-[#e5e7eb] bg-white/80 px-3 py-2 text-xs font-semibold text-[#0e1e14] md:hidden"
            >
              Brief
            </Link>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setActiveTab("ledger")}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0e1e14] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#104023]"
            >
              Get Started
              <PixelArrowIcon className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </motion.header>

        {/* Fluid Responsive Hero Content */}
        <div className="relative z-10 mx-auto mt-14 grid w-full max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <BlurReveal delay={0.05}>
              <h1 className="text-4xl font-semibold leading-[1.12] tracking-[-0.025em] text-[#030303] sm:text-6xl">
                The world&apos;s first{" "}
                <span className="bright-gradient-text">
                  Cash-Flow Guardrail
                </span>
              </h1>
            </BlurReveal>

            <BlurReveal delay={0.14}>
              <p className="mt-4 max-w-lg text-base text-[#5c626e] sm:text-lg">
                Smarter ACH sweeps, zero overdrafts, and pre-qualified credit.
              </p>
            </BlurReveal>

            <BlurReveal delay={0.22}>
              <form onSubmit={handlePromptSubmit} className="mt-8 max-w-lg">
                <div className="bright-glass-pill flex items-center justify-between gap-3 rounded-2xl px-5 py-3.5 transition focus-within:ring-2 focus-within:ring-[#17c95f]/40">
                  <div className="flex flex-1 items-center gap-3">
                    <RadarLensIcon className="h-4 w-4" />
                    <input
                      id="hero-command-input"
                      name="hero_command"
                      type="text"
                      value={heroPrompt}
                      onChange={(e) => setHeroPrompt(e.target.value)}
                      placeholder="Ask anything: R09 risk, ACH ledger, 0% APR..."
                      className="w-full bg-transparent text-sm font-medium text-[#0e1e14] placeholder:text-[#787f88] outline-none"
                    />
                  </div>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    type="submit"
                    aria-label="Run query"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0e1e14] text-white transition hover:bg-[#104023]"
                  >
                    <PixelArrowIcon className="h-4 w-4" />
                  </motion.button>
                </div>
              </form>
            </BlurReveal>

            <BlurReveal delay={0.3}>
              <div className="mt-4 flex flex-wrap gap-3">
                <motion.button
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setSelectedRef("carlos_r09_gig");
                    setActiveTab("risk");
                  }}
                  className="bright-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[#0e1e14]"
                >
                  <RiskGateMark className="h-4 w-4" />
                  Prevent R09 overdrafts
                  <PixelArrowIcon className="h-3.5 w-3.5" />
                </motion.button>
                <motion.button
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveTab("credit")}
                  className="bright-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[#0e1e14]"
                >
                  <PixelSparkMark className="h-4 w-4" />
                  Pre-qualify loan offers
                  <PixelArrowIcon className="h-3.5 w-3.5" />
                </motion.button>
              </div>
            </BlurReveal>
          </div>

          {/* Interactive 3D-Tilt Phone Frame */}
          <div className="flex justify-center lg:col-span-5 lg:justify-end">
            <TiltPhoneCard>
              <div className="w-full rounded-[42px] border-[7px] border-[#0e1e14] bg-white p-4 shadow-[0_30px_70px_rgba(14,30,20,0.16)]">
                <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-[#e5e7eb]" />
                <div className="rounded-3xl bg-gradient-to-b from-[#effaf3] to-white p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-[#5c626e]">
                      {selectedCustomer?.full_name || "Loading..."}
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e3f1e7] px-2 py-0.5 text-[10px] font-bold text-[#15a450]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#17c95f]" />
                      Live ML
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-[#787f88]">Safe Sweep Cap</p>
                  <p className="text-4xl font-bold tracking-tight text-[#0e1e14]">
                    <AnimatedDollar
                      cents={evalResult?.safe_to_sweep_max_cents ?? 0}
                    />
                  </p>

                  <div className="mt-5 space-y-2.5 text-xs">
                    <div className="flex justify-between rounded-2xl bg-white px-3.5 py-2.5 shadow-sm">
                      <span className="text-[#5c626e]">48h Risk</span>
                      <span
                        className={`font-bold ${
                          (evalResult?.overdraft_probability ?? 0) >= 0.4
                            ? "text-[#da3a3a]"
                            : "text-[#15a450]"
                        }`}
                      >
                        {evalResult
                          ? `${(evalResult.overdraft_probability * 100).toFixed(1)}%`
                          : "..."}
                      </span>
                    </div>
                    <div className="flex justify-between rounded-2xl bg-white px-3.5 py-2.5 shadow-sm">
                      <span className="text-[#5c626e]">Available</span>
                      <span className="font-bold">${availDollars}</span>
                    </div>
                    <div className="flex justify-between rounded-2xl bg-white px-3.5 py-2.5 shadow-sm">
                      <span className="text-[#5c626e]">Bright Stash</span>
                      <span className="font-bold text-[#15a450]">
                        {selectedCustomer
                          ? formatUsd(selectedCustomer.stash_balance_cents)
                          : "$0.00"}
                      </span>
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setActiveTab("ledger")}
                    className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0e1e14] py-3 text-xs font-semibold text-white"
                  >
                    Open ACH Ledger
                    <PixelArrowIcon className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              </div>
            </TiltPhoneCard>
          </div>
        </div>
      </section>

      {/* Clean Benchmark Strip */}
      {metrics && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-10"
        >
          <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[#eceef2] pb-8">
            <div>
              <span className="text-[11px] font-semibold tracking-[0.16em] text-[#959aa5] uppercase">
                BACKTEST BENCHMARKS
              </span>
              <p className="mt-0.5 text-xs text-[#787f88]">
                Tested on 1,200 simulated future sweeps
              </p>
            </div>
            <div className="flex flex-wrap gap-8 sm:gap-12">
              <div>
                <p className="text-2xl font-bold">
                  {metrics.overdraft_reduction_pct}%
                </p>
                <p className="text-xs text-[#787f88]">Fewer overdraft bounces</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#15a450]">
                  {metrics.plaid_api_cost_saved_pct}%
                </p>
                <p className="text-xs text-[#787f88]">Fewer paid Plaid checks</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{metrics.roc_auc}</p>
                <p className="text-xs text-[#787f88]">Risk ranking score (AUC)</p>
              </div>
              <div>
                <p className="text-2xl font-bold">&le; 9.0%</p>
                <p className="text-xs text-[#787f88]">Max card debt reported</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Airy Interactive Workspace */}
      <main className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-10">
        {error && (
          <div className="mb-6 rounded-2xl bg-red-50 p-4 text-sm text-[#da3a3a]">
            {error}
          </div>
        )}

        {/* Minimal Persona & Spring Tab Bar */}
        {customers.length > 0 && (
          <div className="mb-10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {customers.map((c) => {
                  const active = c.external_ref === selectedRef;
                  return (
                    <div
                      key={c.external_ref}
                      className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? "bg-[#effaf3] text-[#15a450] ring-1 ring-[#17c95f]"
                          : "bg-[#f7f8fb] text-[#5c626e] hover:bg-[#effaf3]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRef(c.external_ref);
                          trackEvent("persona_select", "/", { persona: c.external_ref });
                        }}
                        className="cursor-pointer"
                      >
                        {c.full_name} • ${Math.round(c.plaid_available_cents / 100)}
                      </button>
                      {c.is_custom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteCustomer(c.external_ref);
                          }}
                          aria-label={`Remove ${c.full_name}`}
                          title={`Remove ${c.full_name}`}
                          className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-bold text-[#787f88] transition hover:bg-red-100 hover:text-[#da3a3a]"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  );
                })}
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void handleAddRandomCustomer()}
                  disabled={addingCustomer}
                  className="rounded-full border border-dashed border-[#17c95f] bg-white px-3.5 py-2 text-xs font-semibold text-[#15a450] transition hover:bg-[#effaf3] disabled:opacity-50"
                >
                  {addingCustomer ? "Adding..." : "+ Add Test Customer"}
                </motion.button>
              </div>

              <SpringTabPills
                tabs={navTabs}
                activeTab={activeTab}
                onChange={(tab) => {
                  setActiveTab(tab);
                  trackEvent("tab_switch", "/", { tab });
                }}
              />
            </div>

            {selectedCustomer?.persona_tagline && (
              <p className="text-xs font-medium text-[#5c626e]">
                <strong className="text-[#0e1e14]">
                  Active Scenario ({selectedCustomer.full_name}):
                </strong>{" "}
                {selectedCustomer.persona_tagline}
              </p>
            )}
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            {selectedCustomer && activeTab === "risk" && (
              <SafeToPullTab
                customer={selectedCustomer}
                evalResult={evalResult}
                requestedDollars={requestedDollars}
                setRequestedDollars={setRequestedDollars}
                availDollars={availDollars}
                setAvailDollars={setAvailDollars}
                currentDollars={currentDollars}
                setCurrentDollars={setCurrentDollars}
                billsDollars={billsDollars}
                setBillsDollars={setBillsDollars}
                stalenessHrs={stalenessHrs}
                setStalenessHrs={setStalenessHrs}
                tokenExpired={tokenExpired}
                setTokenExpired={setTokenExpired}
                loading={evalLoading}
                onCustomerUpdated={loadAll}
              />
            )}
            {selectedCustomer && activeTab === "ledger" && (
              <LedgerTab
                customer={selectedCustomer}
                onLedgerChanged={loadAll}
              />
            )}
            {selectedCustomer && activeTab === "credit" && (
              <CreditAndPreQualTab customer={selectedCustomer} />
            )}
            {activeTab === "audit" && <LiveAuditTab />}
          </motion.div>
        </AnimatePresence>

        {/* Concise Builder Profile Card (No Email/Phone PII) */}
        <section className="mt-16 rounded-[32px] border border-[#eceef2] bg-[#fafbfc] p-7 sm:p-9">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl">
              <span className="text-[11px] font-semibold tracking-[0.16em] text-[#15a450] uppercase">
                ABOUT THE BUILDER
              </span>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#0e1e14]">
                Sriram Kommalapudi
              </h2>
              <p className="mt-1 text-sm font-medium text-[#5c626e]">
                B.E. Computer Engineering &apos;27, PICT Pune • Open to SDE, FDE &amp; AI Engineering
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#5c626e]">
                Built production AI and backend systems across financial decisioning,
                deterministic agent environments, and real-time distributed state.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href="https://sriram-kommalapudi-portfolio.vercel.app"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-[#0e1e14] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#104023]"
              >
                Portfolio Website
              </a>
              <a
                href="https://github.com/StrungPattern-coder/BrightGuard"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-xs font-semibold text-[#0e1e14] transition hover:bg-[#f4f5f8]"
              >
                Inspect Repo on GitHub
              </a>
              <a
                href="https://linkedin.com/in/sriram-kommalapudi"
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-xs font-semibold text-[#0e1e14] transition hover:bg-[#f4f5f8]"
              >
                LinkedIn Profile
              </a>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#eceef2] bg-white p-4">
              <p className="text-[11px] font-bold text-[#15a450] uppercase">Mastercard Intern</p>
              <p className="mt-1 text-xs font-semibold text-[#0e1e14]">Production Decision Systems</p>
              <p className="mt-1 text-[11px] text-[#5c626e]">
                Shipped an adaptive decision engine cutting workflow time from 5–10 min to 30–60 sec across Next.js &amp; Copilot.
              </p>
            </div>
            <div className="rounded-2xl border border-[#eceef2] bg-white p-4">
              <p className="text-[11px] font-bold text-[#15a450] uppercase">Meta x PyTorch x HF</p>
              <p className="mt-1 text-xs font-semibold text-[#0e1e14]">OpenEnv Hackathon Finalist</p>
              <p className="mt-1 text-[11px] text-[#5c626e]">
                Built FastAPI + Docker RL SRE environment with deterministic graders &amp; GRPO training (TRL/LoRA).
              </p>
            </div>
            <div className="rounded-2xl border border-[#eceef2] bg-white p-4">
              <p className="text-[11px] font-bold text-[#15a450] uppercase">Systems &amp; Research</p>
              <p className="mt-1 text-xs font-semibold text-[#0e1e14]">IEEE ICoEIT &apos;25 Author</p>
              <p className="mt-1 text-[11px] text-[#5c626e]">
                Published paper, QuestEd idempotent WebSockets, and CPU-only NLP document intelligence pipelines.
              </p>
            </div>
            <div className="rounded-2xl border border-[#eceef2] bg-white p-4">
              <p className="text-[11px] font-bold text-[#15a450] uppercase">Core Stack</p>
              <p className="mt-1 text-xs font-semibold text-[#0e1e14]">Python, TypeScript, Postgres</p>
              <p className="mt-1 text-[11px] text-[#5c626e]">
                FastAPI, Django, Next.js, Docker, PyTorch, TRL/PEFT, and Odoo India Hackathon Finalist.
              </p>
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
