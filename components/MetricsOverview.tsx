"use client";

import type { ReportTotals } from "@/lib/types";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRatio,
} from "@/lib/metrics";

interface MetricsOverviewProps {
  totals: ReportTotals;
}

export default function MetricsOverview({ totals }: MetricsOverviewProps) {
  const items = [
    { label: "Spend", value: formatCurrency(totals.spend) },
    { label: "Clicks", value: formatNumber(totals.clicks) },
    { label: "CTR", value: formatPercent(totals.ctr) },
    { label: "CVR", value: formatPercent(totals.cvr) },
    { label: "Conversions", value: formatNumber(totals.conversions) },
    { label: "CPA", value: formatCurrency(totals.cpa) },
    {
      label: "ROAS",
      value: totals.roas !== null ? formatRatio(totals.roas) : "—",
    },
  ];

  return (
    <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 px-4 py-3"
        >
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
            {item.label}
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
            {item.value}
          </p>
        </div>
      ))}
    </section>
  );
}
