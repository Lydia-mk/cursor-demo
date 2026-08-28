"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import CampaignTable from "@/components/CampaignTable";
import ChatPanel from "@/components/ChatPanel";
import DocumentReportView from "@/components/DocumentReportView";
import InsightCards from "@/components/InsightCards";
import MetricsOverview from "@/components/MetricsOverview";
import SummaryPanel from "@/components/SummaryPanel";
import UploadZone from "@/components/UploadZone";
import { buildIntelligence, compareBriefToCampaigns } from "@/lib/intelligence";
import { extractDocumentIntelligence } from "@/lib/document-extract";
import {
  clearReportState,
  loadCompanionReport,
  loadReportState,
} from "@/lib/report-storage";
import type { AnalysisSummary, ReportState } from "@/lib/types";

export default function ReportPage() {
  const [report, setReport] = useState<ReportState | null>(null);
  const [companion, setCompanion] = useState<ReportState | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const active = loadReportState();
    setReport(active);
    setCompanion(active ? loadCompanionReport(active.kind) : null);
    setReady(true);
  }, []);

  const intelligence = useMemo(() => {
    if (!report || report.kind !== "csv") return null;
    return buildIntelligence(report.metrics);
  }, [report]);

  const briefComparison = useMemo(() => {
    if (!report || !companion) return null;
    if (report.kind === "csv" && companion.kind === "document") {
      return compareBriefToCampaigns(
        extractDocumentIntelligence(companion.document),
        report.metrics
      );
    }
    if (report.kind === "document" && companion.kind === "csv") {
      return compareBriefToCampaigns(
        extractDocumentIntelligence(report.document),
        companion.metrics
      );
    }
    return null;
  }, [report, companion]);

  const onSummary = (summary: AnalysisSummary) => {
    setReport((prev) => (prev ? { ...prev, summary } : prev));
  };

  const onReportChange = (next: ReportState) => {
    setReport(next);
  };

  const reset = () => {
    clearReportState();
    setReport(null);
  };

  if (!ready) {
    return (
      <main className="mx-auto flex min-h-screen max-w-6xl items-center px-6">
        <p className="text-sm text-[var(--muted)]">Loading report…</p>
      </main>
    );
  }

  if (!report) {
    return (
      <main className="relative mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-10">
        <Link
          href="/"
          className="text-sm text-[var(--muted)] transition hover:text-[var(--accent-deep)]"
        >
          ← Marketing Intelligence Hub
        </Link>
        <h1 className="mt-8 font-[family-name:var(--font-display)] text-4xl text-[var(--ink)]">
          No report in this session
        </h1>
        <p className="mt-3 text-[var(--muted)]">
          Upload a CSV or document, or load a sample demo to open the workspace.
        </p>
        <div className="mt-8">
          <UploadZone variant="inline" />
        </div>
      </main>
    );
  }

  const isDocument = report.kind === "document";

  return (
    <main className="relative mx-auto min-h-screen max-w-6xl px-6 py-8 sm:px-10">
      <header className="animate-rise flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-6">
        <div>
          <Link
            href="/"
            className="text-sm text-[var(--muted)] transition hover:text-[var(--accent-deep)]"
          >
            ← Marketing Intelligence Hub
          </Link>
          <h1 className="mt-3 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[var(--ink)] sm:text-4xl">
            {isDocument ? "Document report" : "Campaign report"}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {isDocument
              ? `${report.fileName} · ${report.document.meta.format.toUpperCase()} · ${report.document.meta.wordCount.toLocaleString()} words`
              : `${report.fileName} · ${report.metrics.totals.campaignCount} campaigns`}
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]"
        >
          Clear & upload new
        </button>
      </header>

      {!isDocument && <ReportNotices report={report} />}
      {isDocument && report.document.truncated && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Extracted text was shortened to fit browser storage. Chat and summary
          use the stored extract, not the original file.
        </p>
      )}

      {companion && (
        <p className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--ink)]">
          {companion.kind === "csv"
            ? `Campaign CSV “${companion.fileName}” from this session is available for comparison — summary and chat can reconcile this brief with those ratios without inventing document metrics.`
            : `Narrative brief “${companion.fileName}” from this session is available — summary and chat can check whether this CSV supports the story.`}
          {briefComparison &&
          (briefComparison.aligned.length || briefComparison.tensions.length) ? (
            <span className="mt-1 block text-[var(--muted)]">
              {briefComparison.aligned[0] ?? briefComparison.tensions[0]}
            </span>
          ) : null}
        </p>
      )}

      {isDocument ? (
        <div className="animate-rise-delay mt-6">
          <DocumentReportView
            fileName={report.fileName}
            document={report.document}
          />
        </div>
      ) : (
        <>
          <div className="animate-rise-delay mt-6">
            <MetricsOverview totals={report.metrics.totals} />
          </div>

          {intelligence && (
            <div className="animate-rise-delay mt-6">
              <InsightCards intelligence={intelligence} />
            </div>
          )}

          <section className="animate-rise-delay-2 mt-8">
            <div className="mb-3 flex items-end justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
                Campaigns
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Sort by spend, CPA, CTR, CVR, or ROAS · action from vs-average
                efficiency
              </p>
            </div>
            <CampaignTable
              campaigns={report.metrics.campaigns}
              classifications={intelligence?.classifications}
            />
          </section>
        </>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {isDocument ? (
          <>
            <SummaryPanel
              kind="document"
              document={report.document}
              companion={companion}
              summary={report.summary}
              onSummary={onSummary}
              onReportChange={onReportChange}
            />
            <ChatPanel
              kind="document"
              document={report.document}
              companion={companion}
            />
          </>
        ) : (
          <>
            <SummaryPanel
              kind="csv"
              rows={report.rows}
              companion={companion}
              summary={report.summary}
              onSummary={onSummary}
              onReportChange={onReportChange}
            />
            <ChatPanel kind="csv" rows={report.rows} companion={companion} />
          </>
        )}
      </div>
    </main>
  );
}

function ReportNotices({
  report,
}: {
  report: Extract<ReportState, { kind: "csv" }>;
}) {
  const notices: string[] = [...(report.warnings ?? [])];
  if (report.truncated && !notices.some((n) => n.startsWith("Kept "))) {
    const original = report.originalCampaignCount ?? report.rows.length;
    notices.unshift(
      `Kept ${report.rows.length} of ${original} campaigns to fit browser storage. Metrics match this subset.`
    );
  }
  if (notices.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2">
      {notices.map((notice) => (
        <li
          key={notice}
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          {notice}
        </li>
      ))}
    </ul>
  );
}
