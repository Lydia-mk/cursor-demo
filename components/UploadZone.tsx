"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiHeaders } from "@/lib/api-client";
import { formatBytes, MAX_UPLOAD_BYTES } from "@/lib/limits";
import { isSupportedUpload } from "@/lib/upload";
import { saveReportState } from "@/lib/report-storage";
import type {
  ColumnMap,
  DocumentContent,
  ReportMetrics,
  CampaignRow,
} from "@/lib/types";

interface ParseResponse {
  kind?: "csv" | "document";
  fileName: string;
  rows?: CampaignRow[];
  columnMap?: ColumnMap;
  errors?: { row?: number; message: string }[];
  warnings?: string[];
  metrics?: ReportMetrics;
  document?: DocumentContent;
  error?: string;
  details?: { row?: number; message: string }[];
}

interface UploadZoneProps {
  variant?: "hero" | "inline";
}

export default function UploadZone({ variant = "hero" }: UploadZoneProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistAndGo = useCallback(
    (data: ParseResponse) => {
      if (data.kind === "document" && data.document) {
      const saved = saveReportState({
        kind: "document",
        fileName: data.fileName,
        document: data.document,
        summary: null,
        createdAt: new Date().toISOString(),
      });
      if (!saved.ok) {
        throw new Error(
          saved.reason === "unavailable"
            ? "Browser storage is unavailable. Try a different browser, or turn off private mode."
            : "Browser storage is full. Try a smaller file, or clear this site’s session data."
        );
      }
      router.push("/report");
      return;
    }

    if (!data.rows?.length || !data.metrics) {
      throw new Error(data.error || "Failed to parse upload.");
    }

    const saved = saveReportState({
      kind: "csv",
      fileName: data.fileName,
      rows: data.rows,
      columnMap: data.columnMap ?? {},
      metrics: data.metrics,
      summary: null,
      createdAt: new Date().toISOString(),
      warnings: data.warnings ?? [],
    });
    if (!saved.ok) {
      throw new Error(
        saved.reason === "unavailable"
          ? "Browser storage is unavailable. Try a different browser, or turn off private mode."
          : "Browser storage is full. Try a smaller CSV, or clear this site’s session data."
      );
    }
      router.push("/report");
    },
    [router]
  );

  const ingest = useCallback(
    async (file: File) => {
      setLoading(true);
      setError(null);
      try {
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error(
            `File too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`
          );
        }
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/parse", {
          method: "POST",
          headers: apiHeaders(),
          body: form,
        });
        const data = (await res.json()) as ParseResponse;
        if (!res.ok) {
          const detail =
            data.details?.map((d) => d.message).join(" ") || data.error;
          throw new Error(detail || "Failed to parse file.");
        }
        persistAndGo(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed.");
      } finally {
        setLoading(false);
      }
    },
    [persistAndGo]
  );

  const loadSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sampleRes = await fetch("/sample-campaigns.csv");
      if (!sampleRes.ok) throw new Error("Could not load sample CSV.");
      const csvText = await sampleRes.text();
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: apiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          csvText,
          fileName: "sample-campaigns.csv",
        }),
      });
      const data = (await res.json()) as ParseResponse;
      if (!res.ok) {
        throw new Error(data.error || "Failed to parse sample CSV.");
      }
      persistAndGo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sample load failed.");
    } finally {
      setLoading(false);
    }
  }, [persistAndGo]);

  const loadSampleDoc = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sampleRes = await fetch("/sample-brief.md");
      if (!sampleRes.ok) throw new Error("Could not load sample Markdown.");
      const text = await sampleRes.text();
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: apiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          text,
          fileName: "sample-brief.md",
        }),
      });
      const data = (await res.json()) as ParseResponse;
      if (!res.ok) {
        throw new Error(data.error || "Failed to parse sample Markdown.");
      }
      persistAndGo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sample load failed.");
    } finally {
      setLoading(false);
    }
  }, [persistAndGo]);

  const onFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!isSupportedUpload(file.name)) {
      setError("Please upload a .csv, .pdf, .md, .docx, or .txt file.");
      return;
    }
    void ingest(file);
  };

  const isHero = variant === "hero";

  return (
    <div className={isHero ? "w-full max-w-xl" : "w-full"}>
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={[
          "relative cursor-pointer rounded-2xl border border-dashed px-6 py-8 transition",
          dragOver
            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
            : "border-[var(--line)] bg-[var(--surface)]/70 hover:border-[var(--accent)]/60 hover:bg-[var(--surface)]",
          isHero ? "backdrop-blur-sm" : "",
        ].join(" ")}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.pdf,.md,.markdown,.docx,.txt,text/csv,text/markdown,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
        />
        <p className="font-[family-name:var(--font-display)] text-xl text-[var(--ink)]">
          {loading ? "Parsing your report…" : "Drop a marketing file"}
        </p>
        <p className="mt-2 text-sm text-[var(--muted)]">
          CSV for campaign metrics · PDF, Markdown, Word, or text for document
          briefs. Max {formatBytes(MAX_UPLOAD_BYTES)}.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center rounded-lg bg-[var(--ink)] px-4 py-2 text-sm font-medium text-[var(--cream)]">
            {loading ? "Working…" : "Choose file"}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={(e) => {
              e.stopPropagation();
              void loadSample();
            }}
            className="inline-flex items-center rounded-lg border border-[var(--line)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-deep)] disabled:opacity-50"
          >
            Load sample CSV
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={(e) => {
              e.stopPropagation();
              void loadSampleDoc();
            }}
            className="inline-flex items-center rounded-lg border border-[var(--line)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-deep)] disabled:opacity-50"
          >
            Load sample Markdown
          </button>
        </div>
      </div>
      {error && (
        <p
          className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
