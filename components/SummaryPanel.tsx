"use client";

import { useState } from "react";
import { apiHeaders } from "@/lib/api-client";
import type {
  AnalysisSummary,
  CampaignRow,
  DocumentContent,
  ReportKind,
  ReportState,
} from "@/lib/types";
import { updateReportSummary } from "@/lib/report-storage";

const OPENAI_FALLBACK_NOTICE =
  "OpenAI was unavailable — showing local heuristic summary instead.";

interface SummaryPanelProps {
  kind: ReportKind;
  rows?: CampaignRow[];
  document?: DocumentContent;
  companion?: ReportState | null;
  summary: AnalysisSummary | null;
  onSummary: (summary: AnalysisSummary) => void;
  onReportChange?: (report: ReportState) => void;
}

export default function SummaryPanel({
  kind,
  rows = [],
  document,
  companion = null,
  summary,
  onSummary,
  onReportChange,
}: SummaryPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canGenerate =
    kind === "csv" ? rows.length > 0 : Boolean(document?.text?.trim());

  const generate = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const companionPayload =
        companion?.kind === "csv"
          ? { companionRows: companion.rows }
          : companion?.kind === "document"
            ? { companionDocument: companion.document }
            : {};

      const body =
        kind === "document"
          ? { kind: "document" as const, document, ...companionPayload }
          : { kind: "csv" as const, rows, ...companionPayload };

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: apiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        summary?: AnalysisSummary;
        error?: string;
        warning?: string;
      };
      if (!res.ok || !data.summary) {
        throw new Error(data.error || "Analyze failed.");
      }
      const saved = updateReportSummary(data.summary);
      if (saved.ok) {
        onReportChange?.(saved.state);
        if (!onReportChange) onSummary(data.summary);
      } else {
        onSummary(data.summary);
        setError(
          "Could not save this summary to browser storage. It will disappear if you refresh."
        );
      }
      if (data.warning === "openai_fallback") {
        setNotice(OPENAI_FALLBACK_NOTICE);
      } else if (saved.ok && saved.truncated) {
        setNotice(
          "Browser storage was full, so the stored campaign list was shortened. Metrics now match that subset."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analyze failed.");
    } finally {
      setLoading(false);
    }
  };

  const insightsTitle =
    kind === "document" ? "Document insights" : "Campaign insights";

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/90 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
            Executive summary
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {kind === "document"
              ? "Goals, claims vs evidence, and next actions from the extracted text."
              : "Efficiency, reallocations, and next actions from your numbers."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void generate()}
          disabled={loading || !canGenerate}
          className="rounded-lg bg-[var(--accent-deep)] px-4 py-2 text-sm font-medium text-[var(--cream)] transition hover:bg-[var(--ink)] disabled:opacity-50"
        >
          {loading ? "Generating…" : summary ? "Refresh summary" : "Generate summary"}
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {notice}
        </p>
      )}

      {!summary && !loading && (
        <p className="mt-6 text-sm text-[var(--muted)]">
          Generate a summary to see executive takeaways. Works without an API key
          using local heuristics; richer with OpenAI.
        </p>
      )}

      {summary && (
        <div className="mt-6 space-y-5">
          <p className="text-[15px] leading-relaxed text-[var(--ink)]">
            {summary.executiveSummary}
          </p>
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
            Source: {summary.source === "openai" ? "OpenAI" : "Local heuristics"}
          </p>

          <ListBlock title="Flags" items={summary.flags ?? []} />
          <ListBlock title="Key metrics" items={summary.keyMetrics} />
          <ListBlock title="Trends" items={summary.trends} />
          <ListBlock title={insightsTitle} items={summary.campaignInsights} />
          <ListBlock title="Recommendations" items={summary.recommendations} />
          <ListBlock title="Next actions" items={summary.nextActions} />
          <ListBlock title="Ask next" items={summary.followUps ?? []} />
        </div>
      )}
    </section>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
        {title}
      </h3>
      <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-[var(--ink)]">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
