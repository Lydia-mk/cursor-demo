import { NextResponse } from "next/server";
import { formatBytes, MAX_UPLOAD_BYTES } from "./limits";
import { checkRateLimit, clientIp, pruneRateLimitBuckets } from "./rate-limit";

/**
 * Optional shared secret. When MIH_API_SECRET is set, clients must send
 * `x-mih-secret: <value>` (or Authorization: Bearer <value>).
 * When unset, routes stay open for local demos.
 */
export function requireApiSecret(request: Request): NextResponse | null {
  const expected = process.env.MIH_API_SECRET?.trim();
  if (!expected) return null;

  const headerSecret = request.headers.get("x-mih-secret")?.trim();
  const auth = request.headers.get("authorization");
  const bearer =
    auth?.toLowerCase().startsWith("bearer ")
      ? auth.slice(7).trim()
      : undefined;

  if (headerSecret === expected || bearer === expected) return null;

  return NextResponse.json(
    { error: "Unauthorized. Provide a valid API secret." },
    { status: 401 }
  );
}

export function enforceRateLimit(
  request: Request,
  route: string
): NextResponse | null {
  pruneRateLimitBuckets();
  const ip = clientIp(request);
  const result = checkRateLimit(`${route}:${ip}`);
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many requests. Please try again shortly." },
    {
      status: 429,
      headers: { "Retry-After": String(result.retryAfterSec) },
    }
  );
}

/** Reject oversized Content-Length when the header is present. */
export function enforceContentLength(request: Request): NextResponse | null {
  const raw = request.headers.get("content-length");
  if (!raw) return null;
  const length = Number(raw);
  if (!Number.isFinite(length) || length < 0) return null;
  if (length > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error: `Payload too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
      },
      { status: 413 }
    );
  }
  return null;
}

export function guardApiRequest(
  request: Request,
  route: string
): NextResponse | null {
  return (
    enforceContentLength(request) ||
    enforceRateLimit(request, route) ||
    requireApiSecret(request)
  );
}

/** Safe client-facing error; log the real one server-side. */
export function publicErrorMessage(
  error: unknown,
  fallback: string
): string {
  console.error(error);
  if (process.env.NODE_ENV !== "production" && error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}
