"use client";

import { trackVisitEvent } from "@/lib/api";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

export function getVisitorContext(): { refTag: string; sessionId: string } {
  if (typeof window === "undefined") {
    return { refTag: "direct", sessionId: "ssr" };
  }

  const params = new URLSearchParams(window.location.search);
  const urlRef = params.get("ref") || params.get("utm_source");
  if (urlRef) {
    sessionStorage.setItem("bg_ref_tag", urlRef.slice(0, 64));
  }
  const refTag = sessionStorage.getItem("bg_ref_tag") || "direct";

  let sessionId = sessionStorage.getItem("bg_session_id");
  if (!sessionId) {
    sessionId = `s-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    sessionStorage.setItem("bg_session_id", sessionId);
  }

  return { refTag, sessionId };
}

export function trackEvent(
  eventName: string,
  path: string,
  metadata: Record<string, unknown> = {}
): void {
  if (typeof window === "undefined") return;
  const { refTag, sessionId } = getVisitorContext();

  // First-party Django/PostgreSQL telemetry (works even if ad-blockers block GA4/Clarity)
  void trackVisitEvent({
    ref_tag: refTag,
    session_id: sessionId,
    event_name: eventName,
    path,
    metadata,
  });

  // Google Analytics 4 event
  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, {
      ref_tag: refTag,
      page_path: path,
      ...metadata,
    });
  }

  // Microsoft Clarity custom tag
  if (typeof window.clarity === "function") {
    window.clarity("set", "ref_tag", refTag);
    window.clarity("event", eventName);
  }
}
