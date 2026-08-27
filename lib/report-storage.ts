import { documentMetaForText } from "./document-text";
import { computeReportMetrics } from "./metrics";
import type {
  AnalysisSummary,
  CsvReportState,
  DocumentReportState,
  LegacyReportState,
  ReportState,
} from "./types";

export const REPORT_STORAGE_KEY = "mih-report-v1";
export const COMPANION_CSV_KEY = "mih-companion-csv-v1";
export const COMPANION_DOC_KEY = "mih-companion-document-v1";

export type SaveReportResult =
  | { ok: true; state: ReportState; truncated: boolean }
  | { ok: false; reason: "quota" | "unavailable" };

const CSV_STORAGE_ROWS = 200;
const CSV_STORAGE_MIN_ROWS = 25;

function normalizeReportState(raw: ReportState | LegacyReportState): ReportState | null {
  if (!raw || typeof raw !== "object") return null;

  if ("kind" in raw && raw.kind === "document") {
    const doc = raw as DocumentReportState;
    if (!doc.document?.text || !doc.fileName) return null;
    return doc;
  }

  const csv = raw as CsvReportState | LegacyReportState;
  if (!csv.rows?.length || !csv.metrics || !csv.fileName) return null;
  return {
    kind: "csv",
    fileName: csv.fileName,
    rows: csv.rows,
    columnMap: csv.columnMap ?? {},
    metrics: computeReportMetrics(csv.rows),
    summary: csv.summary ?? null,
    createdAt: csv.createdAt ?? new Date().toISOString(),
    warnings: "warnings" in csv && Array.isArray(csv.warnings) ? csv.warnings : [],
    truncated: "truncated" in csv ? Boolean(csv.truncated) : false,
    originalCampaignCount:
      "originalCampaignCount" in csv &&
      typeof csv.originalCampaignCount === "number"
        ? csv.originalCampaignCount
        : csv.rows.length,
  };
}

function trySet(value: string): boolean {
  try {
    sessionStorage.setItem(REPORT_STORAGE_KEY, value);
    return true;
  } catch {
    return false;
  }
}

function shrinkWarning(kept: number, original: number): string {
  return `Kept ${kept} of ${original} campaigns to fit browser storage. Metrics match this subset.`;
}

function shrinkCsvForStorage(
  state: CsvReportState,
  maxRows: number
): CsvReportState {
  const original = state.originalCampaignCount ?? state.rows.length;
  const rows = state.rows.slice(0, Math.min(state.rows.length, maxRows));
  const prior = (state.warnings ?? []).filter(
    (w) => !w.startsWith("Kept ") && !w.startsWith("Browser storage")
  );
  return {
    ...state,
    rows,
    metrics: computeReportMetrics(rows),
    truncated: true,
    originalCampaignCount: original,
    warnings: [...prior, shrinkWarning(rows.length, original)],
  };
}

function shrinkDocumentForStorage(
  state: DocumentReportState
): DocumentReportState {
  const text = state.document.preview;
  return {
    ...state,
    document: {
      ...state.document,
      text,
      truncated: true,
      meta: documentMetaForText(
        state.fileName,
        state.document.meta.format,
        text,
        state.document.meta.pageCount
      ),
    },
  };
}

function companionKey(kind: ReportState["kind"]): string {
  return kind === "csv" ? COMPANION_CSV_KEY : COMPANION_DOC_KEY;
}

function saveKindSlot(state: ReportState): void {
  const key = companionKey(state.kind);
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Comparison is optional; quota should not fail the active report.
  }
}

export function saveReportState(state: ReportState): SaveReportResult {
  if (typeof window === "undefined") {
    return { ok: false, reason: "unavailable" };
  }

  const persist = (next: ReportState, truncated: boolean): SaveReportResult => {
    saveKindSlot(next);
    return { ok: true, state: next, truncated };
  };

  const full = JSON.stringify(state);
  if (trySet(full)) {
    return persist(state, false);
  }

  // Quota exceeded — retry with a shorter payload.
  if (state.kind === "document") {
    const shortened = shrinkDocumentForStorage(state);
    if (trySet(JSON.stringify(shortened))) {
      return persist(shortened, true);
    }
    return { ok: false, reason: "quota" };
  }

  const shrunk = shrinkCsvForStorage(state, CSV_STORAGE_ROWS);
  if (trySet(JSON.stringify(shrunk))) {
    return persist(shrunk, true);
  }

  const metricsOnly = shrinkCsvForStorage(shrunk, CSV_STORAGE_MIN_ROWS);
  if (trySet(JSON.stringify(metricsOnly))) {
    return persist(metricsOnly, true);
  }

  return { ok: false, reason: "quota" };
}

export function loadReportState(): ReportState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(REPORT_STORAGE_KEY);
    if (!raw) return null;
    return normalizeReportState(JSON.parse(raw) as ReportState | LegacyReportState);
  } catch {
    return null;
  }
}

function loadKindSlot(kind: ReportState["kind"]): ReportState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(companionKey(kind));
    if (!raw) return null;
    return normalizeReportState(JSON.parse(raw) as ReportState | LegacyReportState);
  } catch {
    return null;
  }
}

/** Last report of the other kind in this session, for brief-vs-CSV comparison. */
export function loadCompanionReport(
  activeKind: ReportState["kind"]
): ReportState | null {
  const other: ReportState["kind"] = activeKind === "csv" ? "document" : "csv";
  const companion = loadKindSlot(other);
  if (!companion || companion.kind === activeKind) return null;
  return companion;
}

export function clearReportState(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(REPORT_STORAGE_KEY);
  } catch {
    // Private mode / blocked storage.
  }
}

export function updateReportSummary(
  summary: AnalysisSummary
): SaveReportResult {
  const current = loadReportState();
  if (!current) return { ok: false, reason: "unavailable" };
  return saveReportState({ ...current, summary } as ReportState);
}
