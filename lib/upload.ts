import type { DocumentFormat } from "./types";

const EXT_TO_FORMAT: Record<string, DocumentFormat> = {
  ".pdf": "pdf",
  ".md": "md",
  ".markdown": "md",
  ".docx": "docx",
  ".txt": "txt",
};

export function getExtension(fileName: string): string {
  const lower = fileName.toLowerCase();
  const idx = lower.lastIndexOf(".");
  return idx >= 0 ? lower.slice(idx) : "";
}

export function detectDocumentFormat(fileName: string): DocumentFormat | null {
  return EXT_TO_FORMAT[getExtension(fileName)] ?? null;
}

export function isCsvFileName(fileName: string): boolean {
  return getExtension(fileName) === ".csv";
}

export function isSupportedUpload(fileName: string): boolean {
  return isCsvFileName(fileName) || detectDocumentFormat(fileName) !== null;
}
