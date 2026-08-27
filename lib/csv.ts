import Papa from "papaparse";
import type {
  CampaignRow,
  CanonicalField,
  ColumnMap,
  ParseError,
  ParseResult,
} from "./types";

/** Aliases ordered most-specific → least-specific within each field. */
const ALIASES: Record<CanonicalField, string[]> = {
  campaign: ["campaign name", "campaign", "ad set", "adset", "name"],
  spend: ["amount spent", "total spend", "ad spend", "spend", "cost"],
  impressions: ["impressions", "imps", "impr"],
  clicks: ["link clicks", "all clicks", "clicks"],
  conversions: ["conversions", "conv", "purchases", "leads", "results"],
  revenue: [
    "conversion value",
    "conv value",
    "purchase value",
    "revenue",
    "sales",
  ],
};

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mapColumns(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  const normalized = headers.map((h) => ({ raw: h, key: normalizeHeader(h) }));
  const claimed = new Set<string>();

  (Object.keys(ALIASES) as CanonicalField[]).forEach((field) => {
    // Prefer the most specific alias that matches an unclaimed header.
    for (const alias of ALIASES[field]) {
      const match = normalized.find(
        (h) => h.key === alias && !claimed.has(h.raw)
      );
      if (match) {
        map[field] = match.raw;
        claimed.add(match.raw);
        break;
      }
    }
  });

  return map;
}

export function coerceNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  const cleaned = String(value)
    .trim()
    .replace(/[$€£¥]/g, "")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .replace(/\((.*)\)/, "-$1");

  if (!cleaned || cleaned === "-" || cleaned === "—") return null;

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function getCell(
  row: Record<string, unknown>,
  columnMap: ColumnMap,
  field: CanonicalField
): unknown {
  const header = columnMap[field];
  if (!header) return undefined;
  return row[header];
}

export function normalizeRows(
  rawRows: Record<string, unknown>[],
  columnMap: ColumnMap
): { rows: CampaignRow[]; errors: ParseError[]; warnings: string[] } {
  const rows: CampaignRow[] = [];
  const errors: ParseError[] = [];
  const warnings: string[] = [];

  if (!columnMap.campaign) {
    errors.push({
      message:
        "Missing required column: campaign (accepted: Campaign, Campaign Name).",
    });
    return { rows, errors, warnings };
  }

  const hasMetric =
    columnMap.spend || columnMap.clicks || columnMap.impressions;
  if (!hasMetric) {
    errors.push({
      message:
        "Need at least one of: spend/cost, clicks, or impressions alongside campaign.",
    });
    return { rows, errors, warnings };
  }

  if (!columnMap.revenue) {
    warnings.push("No revenue column found — ROAS will be unavailable.");
  }

  rawRows.forEach((raw, index) => {
    const rowNumber = index + 2; // header is row 1
    const campaignRaw = getCell(raw, columnMap, "campaign");
    const campaign = campaignRaw == null ? "" : String(campaignRaw).trim();

    if (!campaign) {
      errors.push({ row: rowNumber, message: "Empty campaign name." });
      return;
    }

    const spend = coerceNumber(getCell(raw, columnMap, "spend")) ?? 0;
    const impressions = coerceNumber(getCell(raw, columnMap, "impressions")) ?? 0;
    const clicks = coerceNumber(getCell(raw, columnMap, "clicks")) ?? 0;
    const conversions = coerceNumber(getCell(raw, columnMap, "conversions")) ?? 0;
    const revenueValue = columnMap.revenue
      ? coerceNumber(getCell(raw, columnMap, "revenue"))
      : null;

    if (
      columnMap.spend &&
      getCell(raw, columnMap, "spend") != null &&
      getCell(raw, columnMap, "spend") !== "" &&
      coerceNumber(getCell(raw, columnMap, "spend")) === null
    ) {
      errors.push({
        row: rowNumber,
        message: `Could not parse spend for "${campaign}".`,
      });
      return;
    }

    rows.push({
      campaign,
      spend,
      impressions,
      clicks,
      conversions,
      revenue: revenueValue,
    });
  });

  if (rows.length === 0 && errors.length === 0) {
    errors.push({ message: "CSV contained no data rows." });
  }

  return { rows, errors, warnings };
}

export function parseCsvText(csvText: string): ParseResult {
  const parsed = Papa.parse<Record<string, unknown>>(csvText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
  });

  const errors: ParseError[] = [];

  if (parsed.errors.length > 0) {
    parsed.errors.slice(0, 5).forEach((err) => {
      errors.push({
        row: typeof err.row === "number" ? err.row + 1 : undefined,
        message: err.message,
      });
    });
  }

  const headers = parsed.meta.fields?.filter(Boolean) ?? [];
  if (headers.length === 0) {
    return {
      rows: [],
      columnMap: {},
      errors: [{ message: "Could not detect CSV headers." }],
      warnings: [],
    };
  }

  const columnMap = mapColumns(headers);
  const normalized = normalizeRows(parsed.data, columnMap);

  return {
    rows: normalized.rows,
    columnMap,
    errors: [...errors, ...normalized.errors],
    warnings: normalized.warnings,
  };
}
