"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CampaignTable from "@/components/CampaignTable";
import ChatPanel from "@/components/ChatPanel";
import DocumentReportView from "@/components/DocumentReportView";
import MetricsOverview from "@/components/MetricsOverview";
import SummaryPanel from "@/components/SummaryPanel";
import UploadZone from "@/components/UploadZone";
import { clearReportState, loadReportState } from "@/lib/report-storage";
import type { AnalysisSummary, ReportState } from "@/lib/types";

export default function ReportPage() {
  const [report, setReport] = useState<ReportState | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReport(loadReportState());
    setReady(true);
  }, []);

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

          <section className="animate-rise-delay-2 mt-8">
            <div className="mb-3 flex items-end justify-between gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
                Campaigns
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Sort by spend, CPA, CTR, or ROAS
              </p>
            </div>
            <CampaignTable campaigns={report.metrics.campaigns} />
          </section>
        </>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {isDocument ? (
          <>
            <SummaryPanel
              kind="document"
              document={report.document}
              summary={report.summary}
              onSummary={onSummary}
              onReportChange={onReportChange}
            />
            <ChatPanel kind="document" document={report.document} />
          </>
        ) : (
          <>
            <SummaryPanel
              kind="csv"
              rows={report.rows}
              summary={report.summary}
              onSummary={onSummary}
              onReportChange={onReportChange}
            />
            <ChatPanel kind="csv" rows={report.rows} />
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
