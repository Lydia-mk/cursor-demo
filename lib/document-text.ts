import { MAX_DOCUMENT_TEXT_CHARS } from "./limits";
import type { DocumentContent, DocumentFormat, DocumentMeta } from "./types";

/** Max chars kept in sessionStorage / client report state. */
export const DOCUMENT_STORAGE_MAX_CHARS = 60_000;
/** Preview length shown in the report UI. */
export const DOCUMENT_PREVIEW_MAX_CHARS = 3_500;
/** Max chars sent to OpenAI / heuristic analyzers. */
export const DOCUMENT_ANALYSIS_MAX_CHARS = 14_000;

const TRUNCATION_MARK = "\n\n…[truncated for storage]";
const DOCUMENT_FORMATS = new Set<DocumentFormat>(["pdf", "md", "docx", "txt"]);

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function extractMarkdownHeadings(text: string, limit = 12): string[] {
  const headings: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line.trim());
    if (match) {
      headings.push(match[2].trim());
      if (headings.length >= limit) break;
    }
  }
  return headings;
}

export function extractPlainHeadings(text: string, limit = 12): string[] {
  const headings: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (
      trimmed.length >= 4 &&
      trimmed.length <= 80 &&
      !/[.!?]$/.test(trimmed) &&
      /^[A-Z0-9]/.test(trimmed) &&
      trimmed.split(/\s+/).length <= 12
    ) {
      headings.push(trimmed);
      if (headings.length >= limit) break;
    }
  }
  return headings;
}

function inferTitle(fileName: string, text: string, headings: string[]): string {
  if (headings[0]) return headings[0];
  const firstLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (firstLine && firstLine.length <= 120) return firstLine;
  return fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
}

function stripTruncationMark(text: string): string {
  const idx = text.lastIndexOf(TRUNCATION_MARK);
  if (idx >= 0 && idx === text.length - TRUNCATION_MARK.length) {
    return text.slice(0, idx).trimEnd();
  }
  return text;
}

export function truncate(
  text: string,
  max: number
): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  return {
    text: `${text.slice(0, max).trimEnd()}${TRUNCATION_MARK}`,
    truncated: true,
  };
}

/** Counts and headings from the text actually stored (excludes truncation marker). */
export function documentMetaForText(
  fileName: string,
  format: DocumentFormat,
  storedText: string,
  pageCount: number | null = null
): DocumentMeta {
  const source = stripTruncationMark(storedText);
  const headings =
    format === "md"
      ? extractMarkdownHeadings(source)
      : extractPlainHeadings(source);
  return {
    format,
    wordCount: countWords(source),
    charCount: source.length,
    pageCount,
    title: inferTitle(fileName, source, headings),
    headings,
  };
}

export function withSyncedDocumentMeta(
  fileName: string,
  document: DocumentContent
): DocumentContent {
  const format = DOCUMENT_FORMATS.has(document.meta?.format)
    ? document.meta.format
    : "txt";
  const pageCount =
    typeof document.meta?.pageCount === "number" &&
    Number.isFinite(document.meta.pageCount)
      ? document.meta.pageCount
      : null;
  return {
    ...document,
    meta: documentMetaForText(fileName, format, document.text, pageCount),
  };
}

/**
 * Normalize untrusted client document payloads before heuristic/LLM use.
 */
export function normalizeDocumentContent(
  raw: unknown
): { document: DocumentContent } | { error: string } {
  if (!raw || typeof raw !== "object") {
    return { error: "Provide document content to analyze." };
  }
  const record = raw as Record<string, unknown>;
  const text = typeof record.text === "string" ? record.text : "";
  if (!text.trim()) {
    return { error: "Provide document content to analyze." };
  }
  if (text.length > MAX_DOCUMENT_TEXT_CHARS) {
    return {
      error: `Document text too large (max ${MAX_DOCUMENT_TEXT_CHARS.toLocaleString()} characters).`,
    };
  }

  const metaRaw =
    record.meta && typeof record.meta === "object"
      ? (record.meta as Record<string, unknown>)
      : {};
  const format = DOCUMENT_FORMATS.has(metaRaw.format as DocumentFormat)
    ? (metaRaw.format as DocumentFormat)
    : "txt";
  const preview =
    typeof record.preview === "string" && record.preview.trim()
      ? record.preview.slice(0, DOCUMENT_PREVIEW_MAX_CHARS + TRUNCATION_MARK.length)
      : truncate(text, DOCUMENT_PREVIEW_MAX_CHARS).text;
  const title =
    typeof metaRaw.title === "string" ? metaRaw.title.slice(0, 200) : null;
  const pageCount =
    typeof metaRaw.pageCount === "number" && Number.isFinite(metaRaw.pageCount)
      ? metaRaw.pageCount
      : null;

  const document: DocumentContent = {
    text,
    preview,
    truncated: Boolean(record.truncated),
    meta: {
      format,
      wordCount: 0,
      charCount: 0,
      pageCount,
      title,
      headings: [],
    },
  };

  const synced = withSyncedDocumentMeta("document", document);
  if (title) synced.meta.title = title;
  return { document: synced };
}

export function analysisText(document: DocumentContent): string {
  return truncate(document.text, DOCUMENT_ANALYSIS_MAX_CHARS).text;
}

export function buildDocumentContent(
  fileName: string,
  format: DocumentFormat,
  rawText: string,
  pageCount: number | null = null
): DocumentContent {
  const normalized = rawText.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  const stored = truncate(normalized, DOCUMENT_STORAGE_MAX_CHARS);
  const preview = truncate(normalized, DOCUMENT_PREVIEW_MAX_CHARS).text;
  const meta = documentMetaForText(fileName, format, stored.text, pageCount);

  return {
    text: stored.text,
    preview,
    meta,
    truncated: stored.truncated,
  };
}
