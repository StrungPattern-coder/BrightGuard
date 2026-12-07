"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  BrandPrismMark,
  PixelArrowIcon,
  PulseSyncIcon,
  RadarLensIcon,
  RiskGateMark,
  VaultCheckIcon,
} from "@/components/CustomIcons";
import { AuroraMeshBackdrop, SpotlightGlassCard } from "@/components/MotionPrimitives";
import {
  TelemetryRecentEvent,
  TelemetrySummary,
  clearTelemetryEvents,
  fetchTelemetrySummary,
} from "@/lib/api";

const STORAGE_KEY = "brightguard_telemetry_key";

const OUTREACH_TARGETS = [
  {
    ref: "varun",
    name: "Varun Modi",
    role: "Co-Founder & CTO",
    linkPath: "/brief?ref=varun",
  },
  {
    ref: "avi",
    name: "Avi Patchava",
    role: "Co-Founder & CEO",
    linkPath: "/brief?ref=avi",
  },
  {
    ref: "achyuta",
    name: "Achyuta Angadi",
    role: "Head of HR",
    linkPath: "/brief?ref=achyuta",
  },
  {
    ref: "ridhiman",
    name: "Ridhiman Sabharwal",
    role: "SDE-1 Core Backend",
    linkPath: "/?ref=ridhiman",
  },
];

function formatDevice(ua: string): string {
  if (!ua) return "Unknown";
  if (ua.includes("iPhone")) return "iPhone";
  if (ua.includes("Android")) return "Android";
  const os = ua.includes("Macintosh")
    ? "Mac"
    : ua.includes("Windows")
    ? "Windows"
    : ua.includes("Linux")
    ? "Linux"
    : ua.includes("curl")
    ? "curl"
    : "Other";
  const browser = ua.includes("Edg")
    ? "Edge"
    : ua.includes("Chrome")
    ? "Chrome"
    : ua.includes("Safari")
    ? "Safari"
    : ua.includes("Firefox")
    ? "Firefox"
    : "";
  return browser ? `${os} / ${browser}` : os;
}

function formatEventLabel(evt: TelemetryRecentEvent): string {
  const m = evt.metadata || {};
  switch (evt.event_name) {
    case "page_view":
      return `Opened ${evt.path === "/brief" ? "Plain-English Brief (/brief)" : "Live Workbench (/)"}`;
    case "engaged_heartbeat":
      return m.tab ? `Reading on tab: ${String(m.tab)}` : `Active 30s on ${evt.path}`;
    case "tab_switch":
      return `Switched to tab: ${String(m.tab || "")}`;
    case "persona_select":
      return `Selected persona: ${String(m.persona || "")}`;
    case "ach_sweep":
      return `Ran ACH sweep (${String(m.state || "")})`;
    case "random_customer_created":
      return `Added ${String(m.customer_name || "test customer")}`;
    case "random_customer_deleted":
      return `Deleted ${String(m.customer_ref || "test customer")}`;
    default:
      return evt.event_name;
  }
}

function formatTimeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function TelemetryDashboardPage() {
  const [keyInput, setKeyInput] = useState("");
  const [adminKey, setAdminKey] = useState<string>("");
  const [data, setData] = useState<TelemetrySummary | null>(null);
  const [refFilter, setRefFilter] = useState<string>("");
  const [hideBots, setHideBots] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const loadData = useCallback(
    async (keyToUse: string, activeFilter: string, botsHidden: boolean = hideBots) => {
      if (!keyToUse) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTelemetrySummary(keyToUse, activeFilter || undefined, botsHidden);
        setData(res);
        setAdminKey(keyToUse);
        try {
          window.sessionStorage.setItem(STORAGE_KEY, keyToUse);
        } catch {
          // Ignore storage blocks
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load telemetry");
        setData(null);
        setAdminKey("");
        try {
          window.sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          // Ignore storage blocks
        }
      } finally {
        setLoading(false);
      }
    },
    [hideBots]
  );

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        setKeyInput(saved);
        void loadData(saved, "", true);
      }
    } catch {
      // Ignore storage errors
    }
  }, [loadData]);

  useEffect(() => {
    if (!adminKey || !autoRefresh) return;
    const timer = window.setInterval(() => {
      void loadData(adminKey, refFilter, hideBots);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [adminKey, autoRefresh, refFilter, hideBots, loadData]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    void loadData(keyInput.trim(), refFilter, hideBots);
  };

  const handleLock = () => {
    setAdminKey("");
    setData(null);
    setKeyInput("");
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleClearRef = async (tag?: string, botsOnly?: boolean) => {
    if (!adminKey) return;
    const label = botsOnly ? "automated scanner bot" : tag ? `"${tag}"` : "ALL";
    if (!window.confirm(`Delete ${label} visitor events permanently?`)) return;
    setLoading(true);
    try {
      await clearTelemetryEvents(adminKey, tag, botsOnly);
      await loadData(adminKey, refFilter, hideBots);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = (ref: string, linkPath: string) => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://brightguard.ksriram4584.workers.dev";
    const full = `${origin}${linkPath}`;
    if (navigator?.clipboard) {
      void navigator.clipboard.writeText(full);
      setCopiedRef(ref);
      window.setTimeout(() => setCopiedRef(null), 1800);
    }
  };

  const byRefMap = new Map((data?.by_ref || []).map((r) => [r.ref_tag, r]));
  const totalHumanEngagedMins = Math.round(
    ((data?.by_ref || []).reduce((acc, r) => acc + r.human_heartbeats, 0) * 30) / 60
  );
  const humanOpenedCount = OUTREACH_TARGETS.filter((t) => (byRefMap.get(t.ref)?.human_sessions ?? 0) > 0).length;
  const maxRefEvents = Math.max(1, ...(data?.by_ref || []).map((r) => r.human_events || r.events));

  return (
    <div className="min-h-screen w-full bg-white text-[#0e1e14]">
      <section className="bright-hero-mesh relative w-full overflow-hidden px-5 pb-12 pt-6 sm:px-10 lg:px-16">
        <AuroraMeshBackdrop />

        <header className="bright-glass-pill relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 rounded-full px-5 py-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandPrismMark className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight text-[#0e1e14]">
              bright<span className="text-[#15a450]">guard</span>
            </span>
          </Link>

          <span className="hidden text-xs font-semibold tracking-wider text-[#5c626e] uppercase sm:inline">
            Private Outreach Telemetry
          </span>

          <div className="flex items-center gap-2">
            {adminKey && (
              <button
                type="button"
                onClick={handleLock}
                className="rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2 text-xs font-semibold text-[#0e1e14] transition hover:bg-[#f4f5f8]"
              >
                Lock
              </button>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0e1e14] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#104023]"
            >
              Workbench
              <PixelArrowIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        <div className="relative z-10 mx-auto mt-10 max-w-6xl">
          <span className="bright-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-[#0e1e14]">
            <RadarLensIcon className="h-4 w-4" />
            First-Party Visitor Analytics
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.025em] text-[#030303] sm:text-5xl">
            Outreach &amp; Engagement{" "}
            <span className="bright-gradient-text">Radar</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#5c626e]">
            Tracks every personalized `?ref=` link visit, tab interaction, and 30-second
            reading heartbeat directly from PostgreSQL, even behind ad blockers.
          </p>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl space-y-8 px-5 py-10 sm:px-10">
        {!adminKey ? (
          <SpotlightGlassCard className="mx-auto max-w-md rounded-[32px] border border-[#eceef2] bg-[#fafbfc] p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0e1e14] text-[#17c95f]">
                <RiskGateMark className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-[#0e1e14]">
                  Unlock Telemetry Dashboard
                </h2>
                <p className="text-xs text-[#787f88]">
                  Enter your Render `TELEMETRY_ADMIN_KEY`
                </p>
              </div>
            </div>

            <form onSubmit={handleUnlock} className="mt-6 space-y-4">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Enter your secret telemetry key..."
                required
                className="w-full rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3 text-sm font-medium outline-none focus:border-[#17c95f]"
              />
              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-[#da3a3a]">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading || !keyInput.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0e1e14] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#104023] disabled:opacity-50"
              >
                {loading ? "Verifying..." : "Open Live Dashboard"}
                <PixelArrowIcon className="h-4 w-4" />
              </button>
            </form>
          </SpotlightGlassCard>
        ) : (
          data && (
            <>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadData(adminKey, refFilter, hideBots)}
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0e1e14] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#104023]"
                  >
                    <PulseSyncIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                    Refresh Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoRefresh((v) => !v)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      autoRefresh
                        ? "bg-[#effaf3] text-[#15a450] ring-1 ring-[#17c95f]"
                        : "bg-[#f7f8fb] text-[#5c626e]"
                    }`}
                  >
                    Auto-Refresh: {autoRefresh ? "On (15s)" : "Paused"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !hideBots;
                      setHideBots(next);
                      void loadData(adminKey, refFilter, next);
                    }}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      hideBots
                        ? "bg-[#0e1e14] text-[#17c95f]"
                        : "bg-[#f7f8fb] text-[#5c626e]"
                    }`}
                  >
                    {hideBots ? "Hiding Scanner Bots" : "Showing Scanner Bots"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleClearRef(undefined, true)}
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Wipe Scanner Bots ({data.bot_events_count})
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearRef("direct")}
                    className="rounded-xl border border-[#e5e7eb] bg-white px-3 py-2 text-xs font-semibold text-[#5c626e] hover:bg-[#f7f8fb]"
                  >
                    Clear &ldquo;direct&rdquo; Test Noise
                  </button>
                </div>
              </div>

              {/* Top KPI Strip */}
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-5">
                  <p className="text-xs font-medium text-[#787f88]">Human Opens</p>
                  <p className="mt-1 text-3xl font-bold text-[#15a450]">
                    {humanOpenedCount} / {OUTREACH_TARGETS.length}
                  </p>
                  <p className="mt-1 text-[11px] text-[#5c626e]">Excludes link scanners</p>
                </div>
                <div className="rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-5">
                  <p className="text-xs font-medium text-[#787f88]">Human Sessions</p>
                  <p className="mt-1 text-3xl font-bold text-[#0e1e14]">
                    {data.human_unique_sessions}
                  </p>
                  <p className="mt-1 text-[11px] text-[#5c626e]">+{data.unique_sessions - data.human_unique_sessions} scanner bots</p>
                </div>
                <div className="rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-5">
                  <p className="text-xs font-medium text-[#787f88]">Human Events</p>
                  <p className="mt-1 text-3xl font-bold text-[#0e1e14]">
                    {data.human_total_events}
                  </p>
                  <p className="mt-1 text-[11px] text-[#5c626e]">{data.bot_events_count} bot events ignored</p>
                </div>
                <div className="rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-5">
                  <p className="text-xs font-medium text-[#787f88]">Human Read Time</p>
                  <p className="mt-1 text-3xl font-bold text-[#0e1e14]">
                    {totalHumanEngagedMins}m
                  </p>
                  <p className="mt-1 text-[11px] text-[#5c626e]">Real 30s heartbeats</p>
                </div>
              </div>

              {/* Recipient Watchlist Cards */}
              <section>
                <h2 className="text-lg font-semibold text-[#0e1e14]">
                  Bright Money Outreach Watchlist
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {OUTREACH_TARGETS.map((target) => {
                    const stats = byRefMap.get(target.ref);
                    const humanOpened = (stats?.human_sessions ?? 0) > 0;
                    const botOnly = !humanOpened && (stats?.bot_sessions ?? 0) > 0;
                    const activeMins = stats
                      ? ((stats.human_heartbeats * 30) / 60).toFixed(1)
                      : "0.0";
                    return (
                      <SpotlightGlassCard
                        key={target.ref}
                        className={`rounded-3xl border p-5 ${
                          humanOpened
                            ? "border-[#bae8cb] bg-[#f3fbf6]"
                            : botOnly
                            ? "border-amber-200 bg-amber-50/40"
                            : "border-[#eceef2] bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-[#0e1e14]">
                              {target.name}
                            </h3>
                            <p className="text-xs text-[#5c626e]">{target.role}</p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                              humanOpened
                                ? "bg-[#17c95f] text-[#0e1e14]"
                                : botOnly
                                ? "bg-amber-100 text-amber-800"
                                : "bg-[#f3f4f6] text-[#787f88]"
                            }`}
                          >
                            {humanOpened && (
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0e1e14]" />
                            )}
                            {humanOpened ? "HUMAN OPENED" : botOnly ? "BOT SCAN ONLY" : "WAITING"}
                          </span>
                        </div>

                        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="rounded-xl bg-white/90 p-2">
                            <span className="block text-[10px] text-[#787f88]">Human</span>
                            <strong>{stats?.human_sessions ?? 0}</strong>
                          </div>
                          <div className="rounded-xl bg-white/90 p-2">
                            <span className="block text-[10px] text-[#787f88]">Bot Scan</span>
                            <strong>{stats?.bot_sessions ?? 0}</strong>
                          </div>
                          <div className="rounded-xl bg-white/90 p-2">
                            <span className="block text-[10px] text-[#787f88]">Read</span>
                            <strong>{activeMins}m</strong>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between text-[11px] text-[#5c626e]">
                          <span>
                            Last:{" "}
                            {formatTimeAgo(
                              humanOpened
                                ? stats?.human_last_seen_at ?? null
                                : stats?.last_seen_at ?? null
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyLink(target.ref, target.linkPath)}
                            className="font-semibold text-[#15a450] hover:underline"
                          >
                            {copiedRef === target.ref ? "Copied!" : `Copy ?ref=${target.ref}`}
                          </button>
                        </div>
                      </SpotlightGlassCard>
                    );
                  })}
                </div>
              </section>

              {/* Breakdown Charts */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-[28px] border border-[#eceef2] bg-[#fafbfc] p-6 lg:col-span-6">
                  <h3 className="text-base font-semibold text-[#0e1e14]">
                    Traffic by Reference Tag
                  </h3>
                  <div className="mt-4 space-y-3">
                    {data.by_ref.map((row) => (
                      <div key={row.ref_tag} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              const next = refFilter === row.ref_tag ? "" : row.ref_tag;
                              setRefFilter(next);
                              void loadData(adminKey, next);
                            }}
                            className="font-semibold text-[#0e1e14] hover:text-[#15a450]"
                          >
                            ?ref={row.ref_tag}
                          </button>
                          <span className="text-[#5c626e]">
                            {row.human_sessions} human / {row.bot_sessions} bot • {row.human_events} events
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{
                              width: `${row.human_events > 0 ? Math.max(4, (row.human_events / maxRefEvents) * 100) : 0}%`,
                            }}
                            className="h-full rounded-full bg-[#17c95f]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[28px] border border-[#eceef2] bg-[#fafbfc] p-6 lg:col-span-6">
                  <h3 className="text-base font-semibold text-[#0e1e14]">
                    Actions Taken on Site
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {data.events_by_type.map((e) => (
                      <div
                        key={e.event_name}
                        className="flex items-center justify-between rounded-2xl border border-[#eceef2] bg-white px-4 py-3 text-xs"
                      >
                        <span className="font-medium text-[#5c626e]">{e.event_name}</span>
                        <span className="font-bold text-[#0e1e14]">{e.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Filterable Live Timeline */}
              <section className="rounded-[32px] border border-[#eceef2] bg-white p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#0e1e14]">
                      Recent Visitor Activity
                    </h3>
                    <p className="text-xs text-[#787f88]">
                      Showing latest {data.recent_events.length} events
                      {refFilter ? ` filtered by ?ref=${refFilter}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRefFilter("");
                        void loadData(adminKey, "");
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        refFilter === ""
                          ? "bg-[#0e1e14] text-white"
                          : "bg-[#f3f4f6] text-[#5c626e]"
                      }`}
                    >
                      All
                    </button>
                    {data.by_ref.map((r) => (
                      <button
                        key={r.ref_tag}
                        type="button"
                        onClick={() => {
                          setRefFilter(r.ref_tag);
                          void loadData(adminKey, r.ref_tag);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          refFilter === r.ref_tag
                            ? "bg-[#17c95f] text-[#0e1e14]"
                            : "bg-[#f3f4f6] text-[#5c626e]"
                        }`}
                      >
                        {r.ref_tag}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5 max-h-[460px] space-y-2 overflow-y-auto pr-1">
                  {data.recent_events.map((evt, idx) => (
                    <div
                      key={`${evt.created_at}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fafbfc] px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e3f1e7] text-[#15a450]">
                          <VaultCheckIcon className="h-3.5 w-3.5" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[#0e1e14] px-2 py-0.5 text-[10px] font-bold text-[#17c95f]">
                              ?ref={evt.ref_tag}
                            </span>
                            {evt.is_bot && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                BOT SCANNER
                              </span>
                            )}
                            <span className="font-semibold text-[#0e1e14]">
                              {formatEventLabel(evt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#787f88]">
                            Session {evt.session_id} • {formatDevice(evt.user_agent)} •{" "}
                            {evt.country_hint || "Unknown Geo"}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#787f88]">
                        {new Date(evt.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )
        )}
      </main>
    </div>
  );
}
