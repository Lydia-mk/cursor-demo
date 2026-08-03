import type {
  AnalysisSummary,
  CsvReportState,
  DocumentReportState,
  LegacyReportState,
  ReportState,
} from "./types";

export const REPORT_STORAGE_KEY = "mih-report-v1";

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
    metrics: csv.metrics,
    summary: csv.summary ?? null,
    createdAt: csv.createdAt ?? new Date().toISOString(),
  };
}

export function saveReportState(state: ReportState): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded — retry with a shorter document extract.
    if (state.kind === "document") {
      const shortened: DocumentReportState = {
        ...state,
        document: {
          ...state.document,
          text: state.document.preview,
          truncated: true,
        },
      };
      try {
        sessionStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(shortened));
      } catch {
        // Give up silently; in-memory UI state still works for this page view.
      }
    }
  }
}

export function loadReportState(): ReportState | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(REPORT_STORAGE_KEY);
  if (!raw) return null;
  try {
    return normalizeReportState(JSON.parse(raw) as ReportState | LegacyReportState);
  } catch {
    return null;
  }
}

export function clearReportState(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(REPORT_STORAGE_KEY);
}

export function updateReportSummary(
  summary: AnalysisSummary
): ReportState | null {
  const current = loadReportState();
  if (!current) return null;
  const next = { ...current, summary } as ReportState;
  saveReportState(next);
  return next;
}
