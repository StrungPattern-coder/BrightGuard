import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import AnalyticsScripts from "@/components/AnalyticsScripts";
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-figtree",
});

export const metadata: Metadata = {
  title: "BrightGuard | Cash-Flow Safety, Double-Entry Ledger & Pre-Qual Engine",
  description:
    "Production Django + PostgreSQL + GBDT/SHAP guardrail suite for Bright Money ACH sweeps, Metro 2 Bright Builder protection, and Marketplace Pre-Qualification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={figtree.variable}>
      <body className="min-h-screen bg-bright-surface text-bright-ink antialiased">
        <AnalyticsScripts />
        {children}
      </body>
    </html>
  );
}
