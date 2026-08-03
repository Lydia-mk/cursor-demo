import mammoth from "mammoth";
import { detectDocumentFormat } from "./upload";
import type { DocumentContent, DocumentFormat, DocumentMeta } from "./types";

export { detectDocumentFormat, isCsvFileName, isSupportedUpload } from "./upload";

/** Max chars kept in sessionStorage / client report state. */
export const DOCUMENT_STORAGE_MAX_CHARS = 60_000;
/** Preview length shown in the report UI. */
export const DOCUMENT_PREVIEW_MAX_CHARS = 3_500;
/** Max chars sent to OpenAI / heuristic analyzers. */
export const DOCUMENT_ANALYSIS_MAX_CHARS = 14_000;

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

function extractPlainHeadings(text: string, limit = 12): string[] {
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

function truncate(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  return {
    text: `${text.slice(0, max).trimEnd()}\n\n…[truncated for storage]`,
    truncated: true,
  };
}

export function buildDocumentContent(
  fileName: string,
  format: DocumentFormat,
  rawText: string,
  pageCount: number | null = null
): DocumentContent {
  const normalized = rawText.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  const headings =
    format === "md"
      ? extractMarkdownHeadings(normalized)
      : extractPlainHeadings(normalized);

  const meta: DocumentMeta = {
    format,
    wordCount: countWords(normalized),
    charCount: normalized.length,
    pageCount,
    title: inferTitle(fileName, normalized, headings),
    headings,
  };

  const stored = truncate(normalized, DOCUMENT_STORAGE_MAX_CHARS);
  const preview = truncate(normalized, DOCUMENT_PREVIEW_MAX_CHARS).text;

  return {
    text: stored.text,
    preview,
    meta,
    truncated: stored.truncated,
  };
}

export function analysisText(document: DocumentContent): string {
  return truncate(document.text, DOCUMENT_ANALYSIS_MAX_CHARS).text;
}

async function extractPdfText(buffer: Buffer): Promise<{ text: string; pageCount: number | null }> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return {
      text: result.text || "",
      pageCount: typeof result.total === "number" ? result.total : null,
    };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value || "";
}

export async function extractDocumentFromBuffer(
  fileName: string,
  buffer: Buffer
): Promise<DocumentContent> {
  const format = detectDocumentFormat(fileName);
  if (!format) {
    throw new Error(
      "Unsupported document type. Use .pdf, .md, .docx, or .txt."
    );
  }

  if (format === "pdf") {
    const { text, pageCount } = await extractPdfText(buffer);
    if (!text.trim()) {
      throw new Error(
        "Could not extract text from this PDF. Scanned/image-only PDFs are not supported."
      );
    }
    return buildDocumentContent(fileName, format, text, pageCount);
  }

  if (format === "docx") {
    const text = await extractDocxText(buffer);
    if (!text.trim()) {
      throw new Error("Could not extract text from this Word document.");
    }
    return buildDocumentContent(fileName, format, text, null);
  }

  // md / txt
  const text = buffer.toString("utf8");
  if (!text.trim()) {
    throw new Error("Document appears empty.");
  }
  return buildDocumentContent(fileName, format, text, null);
}

export async function extractDocumentFromFile(file: File): Promise<DocumentContent> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return extractDocumentFromBuffer(file.name || "document.txt", buffer);
}
