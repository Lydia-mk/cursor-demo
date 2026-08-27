export type CanonicalField =
  | "campaign"
  | "spend"
  | "impressions"
  | "clicks"
  | "conversions"
  | "revenue";

export type ColumnMap = Partial<Record<CanonicalField, string>>;

export type ReportKind = "csv" | "document";

export type DocumentFormat = "pdf" | "md" | "docx" | "txt";

export interface CampaignRow {
  campaign: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number | null;
}

export interface ParseError {
  row?: number;
  message: string;
}

export interface ParseResult {
  rows: CampaignRow[];
  columnMap: ColumnMap;
  errors: ParseError[];
  warnings: string[];
}

export interface CampaignMetrics {
  campaign: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number | null;
  ctr: number | null;
  cpc: number | null;
  cpa: number | null;
  roas: number | null;
}

export type RevenueCoverage = "complete" | "partial" | "none";

export interface ReportTotals {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number | null;
  /** complete = every row has revenue; partial = some rows; none = no revenue values. */
  revenueCoverage: RevenueCoverage;
  ctr: number | null;
  cpc: number | null;
  cpa: number | null;
  roas: number | null;
  campaignCount: number;
}

export interface ReportMetrics {
  totals: ReportTotals;
  campaigns: CampaignMetrics[];
}

export interface DocumentMeta {
  format: DocumentFormat;
  wordCount: number;
  charCount: number;
  pageCount: number | null;
  title: string | null;
  headings: string[];
}

export interface DocumentContent {
  /** Extracted text (may be truncated for sessionStorage). */
  text: string;
  /** Short preview for the report UI. */
  preview: string;
  meta: DocumentMeta;
  truncated: boolean;
}

export interface AnalysisSummary {
  executiveSummary: string;
  keyMetrics: string[];
  trends: string[];
  campaignInsights: string[];
  recommendations: string[];
  nextActions: string[];
  source: "openai" | "heuristic";
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CsvReportState {
  kind: "csv";
  fileName: string;
  rows: CampaignRow[];
  columnMap: ColumnMap;
  metrics: ReportMetrics;
  summary: AnalysisSummary | null;
  createdAt: string;
  warnings?: string[];
  /** True when sessionStorage could not hold the full row set. */
  truncated?: boolean;
  originalCampaignCount?: number;
}

export interface DocumentReportState {
  kind: "document";
  fileName: string;
  document: DocumentContent;
  summary: AnalysisSummary | null;
  createdAt: string;
}

export type ReportState = CsvReportState | DocumentReportState;

/** Legacy session payloads without `kind` are treated as CSV. */
export type LegacyReportState = Omit<CsvReportState, "kind"> & { kind?: "csv" };
