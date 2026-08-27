"use client";

import type { DocumentContent, DocumentExtract } from "@/lib/types";
import { extractDocumentIntelligence } from "@/lib/document-extract";

interface DocumentReportViewProps {
  fileName: string;
  document: DocumentContent;
}

function ChipList({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {items.map((item) => (
        <li
          key={item}
          className="rounded-lg border border-[var(--line)] bg-[var(--mist)]/40 px-2.5 py-1 text-xs text-[var(--ink)]"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

function ExtractBlock({ extract }: { extract: DocumentExtract }) {
  const hasStructure =
    extract.goals.length ||
    extract.namedCampaigns.length ||
    extract.channels.length ||
    extract.audiences.length ||
    extract.kpis.length;

  if (!hasStructure) return null;

  return (
    <div className="mt-6 grid gap-5 sm:grid-cols-2">
      {extract.namedCampaigns.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            Named initiatives
          </h3>
          <ChipList items={extract.namedCampaigns} />
        </div>
      )}
      {extract.channels.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            Channels referenced
          </h3>
          <ChipList items={extract.channels} />
        </div>
      )}
      {extract.audiences.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            Audience language
          </h3>
          <ChipList items={extract.audiences} />
        </div>
      )}
      {extract.kpis.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            KPI mentions
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[var(--ink)]">
            {extract.kpis.slice(0, 6).map((kpi) => (
              <li key={kpi.name}>
                <span className="font-medium">{kpi.name}</span>
                <span className="text-[var(--muted)]">
                  {kpi.hasNumber ? " · figure nearby in text" : " · no figure beside the word"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {extract.goals.length > 0 && (
        <div className="sm:col-span-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            Goals / objectives in text
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-[var(--ink)]">
            {extract.goals.map((goal) => (
              <li key={goal} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                <span>{goal}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {extract.claims.some((c) => !c.hasEvidence) && (
        <div className="sm:col-span-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
            Unquantified claims
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-[var(--ink)]">
            {extract.claims
              .filter((c) => !c.hasEvidence)
              .slice(0, 4)
              .map((claim) => (
                <li key={claim.claim} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span>{claim.claim}</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function DocumentReportView({
  fileName,
  document,
}: DocumentReportViewProps) {
  const { meta, preview, truncated } = document;
  const formatLabel = String(meta.format ?? "txt").toUpperCase();
  const headings = meta.headings ?? [];
  const extract = extractDocumentIntelligence(document);

  const stats = [
    { label: "Format", value: formatLabel },
    { label: "Words", value: meta.wordCount.toLocaleString() },
    { label: "Characters", value: meta.charCount.toLocaleString() },
    {
      label: "Pages",
      value: meta.pageCount != null ? String(meta.pageCount) : "—",
    },
    {
      label: "Headings",
      value: String(headings.length),
    },
  ];

  return (
    <div className="space-y-6">
      <section
        aria-label="Document metadata"
        className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        {stats.map((item) => (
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

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/90 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
              Document extract
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {meta.title ? `“${meta.title}” · ` : ""}
              {fileName}
              {truncated ? " · text truncated for session storage" : ""}
            </p>
          </div>
        </div>

        {headings.length > 0 && (
          <div className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
              Detected headings
            </h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {headings.map((heading) => (
                <li
                  key={heading}
                  className="rounded-lg border border-[var(--line)] bg-[var(--mist)]/40 px-2.5 py-1 text-xs text-[var(--ink)]"
                >
                  {heading}
                </li>
              ))}
            </ul>
          </div>
        )}

        <ExtractBlock extract={extract} />

        <pre className="mt-5 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--mist)]/35 p-4 font-[family-name:var(--font-body)] text-sm leading-relaxed text-[var(--ink)]">
          {preview || "No extractable text."}
        </pre>
      </section>
    </div>
  );
}
