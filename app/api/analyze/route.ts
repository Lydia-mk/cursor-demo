import { NextResponse } from "next/server";
import { guardApiRequest, publicErrorMessage } from "@/lib/api-guard";
import { buildHeuristicDocumentSummary } from "@/lib/document-insights";
import { normalizeDocumentContent } from "@/lib/document-text";
import { buildHeuristicSummary } from "@/lib/insights";
import { computeReportMetrics } from "@/lib/metrics";
import {
  generateOpenAIDocumentSummary,
  generateOpenAISummary,
  hasOpenAIKey,
} from "@/lib/openai";
import { normalizeCampaignRows } from "@/lib/validate-rows";
import type { DocumentContent } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = guardApiRequest(request, "analyze");
  if (blocked) return blocked;

  try {
    const body = (await request.json()) as {
      kind?: "csv" | "document";
      rows?: unknown;
      document?: unknown;
    };

    const kind =
      body.kind ??
      (body.document
        ? "document"
        : Array.isArray(body.rows)
          ? "csv"
          : undefined);

    if (kind === "document") {
      const normalizedDoc = normalizeDocumentContent(body.document);
      if ("error" in normalizedDoc) {
        const status = normalizedDoc.error.includes("too large") ? 413 : 400;
        return NextResponse.json(
          { error: normalizedDoc.error },
          { status }
        );
      }
      return await analyzeDocument(normalizedDoc.document);
    }

    const normalized = normalizeCampaignRows(body.rows);
    if ("error" in normalized) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    const metrics = computeReportMetrics(normalized.rows);

    if (hasOpenAIKey()) {
      try {
        const summary = await generateOpenAISummary(metrics);
        return NextResponse.json({ summary, metrics });
      } catch (error) {
        console.error("OpenAI analyze failed:", error);
        const summary = buildHeuristicSummary(metrics);
        return NextResponse.json({
          summary,
          metrics,
          warning: "openai_fallback",
        });
      }
    }

    const summary = buildHeuristicSummary(metrics);
    return NextResponse.json({ summary, metrics });
  } catch (error) {
    return NextResponse.json(
      { error: publicErrorMessage(error, "Failed to analyze report.") },
      { status: 500 }
    );
  }
}

async function analyzeDocument(document: DocumentContent) {
  if (hasOpenAIKey()) {
    try {
      const summary = await generateOpenAIDocumentSummary(document);
      return NextResponse.json({ summary });
    } catch (error) {
      console.error("OpenAI document analyze failed:", error);
      const summary = buildHeuristicDocumentSummary(document);
      return NextResponse.json({
        summary,
        warning: "openai_fallback",
      });
    }
  }

  const summary = buildHeuristicDocumentSummary(document);
  return NextResponse.json({ summary });
}
