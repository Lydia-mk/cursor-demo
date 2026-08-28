import type {
  CampaignMetrics,
  CampaignRow,
  ReportMetrics,
  ReportTotals,
} from "./types";

function safeRatio(numerator: number, denominator: number): number | null {
  if (!denominator || !Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    return null;
  }
  return numerator / denominator;
}

export function computeCampaignMetrics(row: CampaignRow): CampaignMetrics {
  const hasRevenue = row.revenue !== null;
  return {
    campaign: row.campaign,
    spend: row.spend,
    impressions: row.impressions,
    clicks: row.clicks,
    conversions: row.conversions,
    revenue: row.revenue,
    ctr: safeRatio(row.clicks, row.impressions),
    cvr: safeRatio(row.conversions, row.clicks),
    cpc: safeRatio(row.spend, row.clicks),
    cpa: safeRatio(row.spend, row.conversions),
    roas: hasRevenue ? safeRatio(row.revenue ?? 0, row.spend) : null,
  };
}

export function computeReportMetrics(rows: CampaignRow[]): ReportMetrics {
  const campaigns = rows.map(computeCampaignMetrics);

  const spend = rows.reduce((sum, r) => sum + r.spend, 0);
  const impressions = rows.reduce((sum, r) => sum + r.impressions, 0);
  const clicks = rows.reduce((sum, r) => sum + r.clicks, 0);
  const conversions = rows.reduce((sum, r) => sum + r.conversions, 0);

  const revenueValues = rows
    .map((r) => r.revenue)
    .filter((v): v is number => v !== null);
  const hasAnyRevenue = revenueValues.length > 0;
  const allRowsHaveRevenue =
    rows.length > 0 && rows.every((r) => r.revenue !== null);
  const revenueCoverage = allRowsHaveRevenue
    ? "complete"
    : hasAnyRevenue
      ? "partial"
      : "none";
  const revenue = hasAnyRevenue
    ? revenueValues.reduce((sum, v) => sum + v, 0)
    : null;

  // Only blend ROAS when every row has revenue. Partial revenue over total
  // spend is easy to misread as account ROAS.
  const totals: ReportTotals = {
    spend,
    impressions,
    clicks,
    conversions,
    revenue,
    revenueCoverage,
    ctr: safeRatio(clicks, impressions),
    cvr: safeRatio(conversions, clicks),
    cpc: safeRatio(spend, clicks),
    cpa: safeRatio(spend, conversions),
    roas: allRowsHaveRevenue ? safeRatio(revenue ?? 0, spend) : null,
    campaignCount: rows.length,
  };

  return { totals, campaigns };
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(2)}%`;
}

export function formatRatio(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}x`;
}
