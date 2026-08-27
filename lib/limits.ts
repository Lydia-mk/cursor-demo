/** Max upload / JSON body size for /api/parse (bytes). */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB

/** Max campaign rows accepted by analyze/chat. */
export const MAX_CAMPAIGN_ROWS = 5_000;

/** Max document text chars accepted by analyze/chat. */
export const MAX_DOCUMENT_TEXT_CHARS = 80_000;

/** Max question length for chat. */
export const MAX_QUESTION_CHARS = 2_000;

/** Fixed-window rate limit: requests per window per IP (per process). */
export const RATE_LIMIT_MAX = 40;
export const RATE_LIMIT_WINDOW_MS = 60_000;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
