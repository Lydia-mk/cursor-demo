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
  /** Conversions / clicks (landing + offer efficiency). */
  cvr: number | null;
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
  /** Account conversion rate (conversions / clicks). */
  cvr: number | null;
  cpc: number | null;
  cpa: number | null;
  roas: number | null;
  campaignCount: number;
}

export interface ReportMetrics {
  totals: ReportTotals;
  campaigns: CampaignMetrics[];
}

export type InsightTone = "positive" | "warning" | "critical" | "neutral";

export type RecommendedAction = "scale" | "pause" | "test" | "protect" | "watch";

export type CampaignObjective =
  | "purchase"
  | "lead"
  | "awareness"
  | "app"
  | "unknown";

export interface InsightCard {
  title: string;
  body: string;
  tone: InsightTone;
}

export interface DataQualityIssue {
  code: string;
  severity: InsightTone;
  message: string;
  campaign?: string;
}

export interface CampaignClassification {
  campaign: string;
  action: RecommendedAction;
  reason: string;
  spendShare: number;
  vsCpaPct: number | null;
  vsCtrPct: number | null;
  vsCvrPct: number | null;
  vsRoasPct: number | null;
  volumeLimited: boolean;
  inferredChannel: string;
  objective: CampaignObjective;
}

export interface ReallocationMove {
  from: string;
  to: string;
  amount: number;
  rationale: string;
  estimatedExtraConversions: number | null;
  estimatedRevenueDelta: number | null;
  caveat: string;
}

export interface ChannelRollup {
  channel: string;
  spend: number;
  spendShare: number;
  conversions: number;
  cpa: number | null;
  ctr: number | null;
  cvr: number | null;
  roas: number | null;
  campaignCount: number;
}

export interface CampaignIntelligence {
  cards: InsightCard[];
  quality: DataQualityIssue[];
  classifications: CampaignClassification[];
  reallocations: ReallocationMove[];
  concentration: {
    topCampaign: string | null;
    topShare: number;
    top3Share: number;
    herfindahl: number;
    note: string;
  };
  channels: ChannelRollup[];
  anomalies: string[];
  /** ROAS on rows with revenue > 0, excluding $0-value converting campaigns. */
  purchaseOnlyRoas: number | null;
  leadGenCampaigns: string[];
}

export interface DocumentKpiMention {
  name: string;
  snippet: string;
  hasNumber: boolean;
}

export interface DocumentExtract {
  goals: string[];
  kpis: DocumentKpiMention[];
  audiences: string[];
  channels: string[];
  constraints: string[];
  namedCampaigns: string[];
  claims: { claim: string; hasEvidence: boolean }[];
  inDocRecommendations: string[];
}

export interface BriefComparison {
  aligned: string[];
  tensions: string[];
  namedInBriefOnly: string[];
  topCsvUnmentioned: string[];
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
  /** Data-quality or interpretation flags (optional for legacy summaries). */
  flags?: string[];
  /** Suggested analyst follow-up questions. */
  followUps?: string[];
  source: "openai" | "heuristic";
}

export interface ChatAnswer {
  answer: string;
  followUps: string[];
  source: "openai" | "heuristic";
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  followUps?: string[];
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
