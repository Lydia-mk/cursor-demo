import mammoth from "mammoth";
import { detectDocumentFormat } from "./upload";
import { buildDocumentContent } from "./document-text";
import type { DocumentContent } from "./types";

export { detectDocumentFormat, isCsvFileName, isSupportedUpload } from "./upload";
export {
  DOCUMENT_ANALYSIS_MAX_CHARS,
  DOCUMENT_PREVIEW_MAX_CHARS,
  DOCUMENT_STORAGE_MAX_CHARS,
  analysisText,
  buildDocumentContent,
  countWords,
  documentMetaForText,
  extractMarkdownHeadings,
  normalizeDocumentContent,
  withSyncedDocumentMeta,
} from "./document-text";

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
