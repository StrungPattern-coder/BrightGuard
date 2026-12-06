"use client";

import React, { useEffect, useState } from "react";
import { SpotlightGlassCard } from "@/components/MotionPrimitives";
import { fetchAuditReport } from "@/lib/api";

export default function LiveAuditTab() {
  const [audit, setAudit] = useState<{
    findings_count: number;
    findings: Array<{
      id: string;
      severity: string;
      surface: string;
      title: string;
      business_impact: string;
    }>;
  } | null>(null);

  useEffect(() => {
    void fetchAuditReport().then(setAudit);
  }, []);

  return (
    <section className="rounded-[32px] border border-[#eceef2] bg-white p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="bright-gradient-text text-3xl font-semibold tracking-[-0.02em]">
            Live `brightmoney.co` Findings
          </h2>
          <p className="mt-1 text-xs text-[#5c626e]">
            Real bugs and copy mismatches we found directly on Bright Money&apos;s
            public production pages (Nov 2026) and fixed in this repo.
          </p>
        </div>
        {audit && (
          <span className="rounded-full bg-[#0e1e14] px-3.5 py-1 text-xs font-semibold text-[#17c95f]">
            {audit.findings_count} Verified
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {audit?.findings.map((f) => (
          <SpotlightGlassCard
            key={f.id}
            className="rounded-3xl border border-[#eceef2] bg-[#fafbfc] p-5"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold text-[#0e1e14]">{f.id}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  f.severity === "HIGH"
                    ? "bg-red-100 text-[#da3a3a]"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {f.severity}
              </span>
            </div>
            <h3 className="mt-2 text-base font-semibold text-[#0e1e14]">
              {f.title}
            </h3>
            <p className="mt-1 text-xs text-[#5c626e]">{f.business_impact}</p>
          </SpotlightGlassCard>
        ))}
      </div>
    </section>
  );
}
