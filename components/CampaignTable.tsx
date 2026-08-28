"use client";

import { useMemo, useState } from "react";
import type {
  CampaignClassification,
  CampaignMetrics,
  RecommendedAction,
} from "@/lib/types";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRatio,
} from "@/lib/metrics";

type SortKey = "spend" | "cpa" | "ctr" | "cvr" | "roas" | "campaign";

const ACTION_STYLE: Record<RecommendedAction, string> = {
  scale: "bg-[var(--accent-soft)] text-[var(--accent-deep)]",
  protect: "bg-[var(--mist)] text-[var(--ink)]",
  pause: "bg-red-50 text-red-800",
  test: "bg-amber-50 text-amber-900",
  watch: "bg-[var(--surface)] text-[var(--muted)]",
};

interface CampaignTableProps {
  campaigns: CampaignMetrics[];
  classifications?: CampaignClassification[];
}

export default function CampaignTable({
  campaigns,
  classifications = [],
}: CampaignTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const classByName = useMemo(() => {
    return new Map(classifications.map((c) => [c.campaign, c]));
  }, [classifications]);

  const sorted = useMemo(() => {
    const copy = [...campaigns];
    copy.sort((a, b) => {
      if (sortKey === "campaign") {
        const cmp = a.campaign.localeCompare(b.campaign);
        return sortDir === "asc" ? cmp : -cmp;
      }
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortDir === "asc" ? av - bv : bv - av;
    });
    return copy;
  }, [campaigns, sortKey, sortDir]);

  const toggle = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "campaign" || key === "cpa" ? "asc" : "desc");
    }
  };

  const headerBtn = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => toggle(key)}
      className="inline-flex items-center gap-1 text-left text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)] hover:text-[var(--ink)]"
    >
      {label}
      {sortKey === key && (
        <span aria-hidden className="text-[var(--accent)]">
          {sortDir === "asc" ? "↑" : "↓"}
        </span>
      )}
    </button>
  );

  if (campaigns.length === 0) {
    return (
      <p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-6 text-sm text-[var(--muted)]">
        No campaign rows to display.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]/90">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-[var(--line)] bg-[var(--mist)]/60">
          <tr>
            <th className="px-4 py-3">{headerBtn("campaign", "Campaign")}</th>
            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              Action
            </th>
            <th className="px-4 py-3">{headerBtn("spend", "Spend")}</th>
            <th className="px-4 py-3">{headerBtn("ctr", "CTR")}</th>
            <th className="px-4 py-3">{headerBtn("cvr", "CVR")}</th>
            <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              Conv.
            </th>
            <th className="px-4 py-3">{headerBtn("cpa", "CPA")}</th>
            <th className="px-4 py-3">{headerBtn("roas", "ROAS")}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, idx) => {
            const cls = classByName.get(row.campaign);
            const action = cls?.action ?? "watch";
            return (
              <tr
                key={`${row.campaign}-${idx}`}
                className="border-b border-[var(--line)]/70 last:border-0 hover:bg-[var(--mist)]/40"
              >
                <td className="px-4 py-3 font-medium text-[var(--ink)]">
                  <span>{row.campaign}</span>
                  {cls?.inferredChannel && cls.inferredChannel !== "Unclassified" && (
                    <span className="mt-0.5 block text-[11px] font-normal text-[var(--muted)]">
                      {cls.inferredChannel}
                      {cls.volumeLimited ? " · thin volume" : ""}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${ACTION_STYLE[action]}`}
                    title={cls?.reason}
                  >
                    {action}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">{formatCurrency(row.spend)}</td>
                <td className="px-4 py-3 tabular-nums">{formatPercent(row.ctr)}</td>
                <td className="px-4 py-3 tabular-nums">{formatPercent(row.cvr)}</td>
                <td className="px-4 py-3 tabular-nums">
                  {formatNumber(row.conversions)}
                </td>
                <td className="px-4 py-3 tabular-nums">{formatCurrency(row.cpa)}</td>
                <td className="px-4 py-3 tabular-nums">{formatRatio(row.roas)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
