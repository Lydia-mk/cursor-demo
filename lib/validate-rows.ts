import { coerceNumber } from "./csv";
import { MAX_CAMPAIGN_ROWS } from "./limits";
import type { CampaignRow } from "./types";

function asFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const coerced = coerceNumber(value);
  return coerced ?? fallback;
}

function asOptionalRevenue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  return coerceNumber(value);
}

/**
 * Normalize untrusted client/session campaign rows before metrics or LLM use.
 * Rejects empty or oversized payloads; coerces numeric fields so reduce never
 * string-concatenates.
 */
export function normalizeCampaignRows(
  raw: unknown
): { rows: CampaignRow[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: "Provide campaign rows to analyze." };
  }
  if (raw.length > MAX_CAMPAIGN_ROWS) {
    return {
      error: `Too many campaign rows (max ${MAX_CAMPAIGN_ROWS.toLocaleString()}).`,
    };
  }

  const rows: CampaignRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      return { error: `Invalid campaign row at index ${i}.` };
    }
    const record = item as Record<string, unknown>;
    const campaign =
      record.campaign == null ? "" : String(record.campaign).trim().slice(0, 200);
    if (!campaign) {
      return { error: `Empty campaign name at index ${i}.` };
    }

    rows.push({
      campaign,
      spend: asFiniteNumber(record.spend, 0),
      impressions: asFiniteNumber(record.impressions, 0),
      clicks: asFiniteNumber(record.clicks, 0),
      conversions: asFiniteNumber(record.conversions, 0),
      revenue: asOptionalRevenue(record.revenue),
    });
  }

  return { rows };
}
