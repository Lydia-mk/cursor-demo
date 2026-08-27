/**
 * Optional shared secret for API routes. Must match server `MIH_API_SECRET`
 * when that env var is set. Exposed to the browser intentionally as a light
 * gate against casual abuse — not a substitute for real auth.
 */
export function apiHeaders(
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const secret = process.env.NEXT_PUBLIC_MIH_API_SECRET?.trim();
  if (secret) {
    headers["x-mih-secret"] = secret;
  }
  return headers;
}
