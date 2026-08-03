import { NextResponse } from "next/server";
import { buildHeuristicDocumentSummary } from "@/lib/document-insights";
import { buildHeuristicSummary } from "@/lib/insights";
import { computeReportMetrics } from "@/lib/metrics";
import {
  generateOpenAIDocumentSummary,
  generateOpenAISummary,
  hasOpenAIKey,
} from "@/lib/openai";
import type { CampaignRow, DocumentContent } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      kind?: "csv" | "document";
      rows?: CampaignRow[];
      document?: DocumentContent;
    };

    const kind =
      body.kind ??
      (body.document ? "document" : body.rows?.length ? "csv" : undefined);

    if (kind === "document") {
      if (!body.document?.text?.trim()) {
        return NextResponse.json(
          { error: "Provide document content to analyze." },
          { status: 400 }
        );
      }
      return analyzeDocument(body.document);
    }

    if (!body.rows?.length) {
      return NextResponse.json(
        { error: "Provide campaign rows to analyze." },
        { status: 400 }
      );
    }

    const metrics = computeReportMetrics(body.rows);

    if (hasOpenAIKey()) {
      try {
        const summary = await generateOpenAISummary(metrics);
        return NextResponse.json({ summary, metrics });
      } catch (error) {
        const summary = buildHeuristicSummary(metrics);
        const message =
          error instanceof Error ? error.message : "OpenAI analyze failed";
        return NextResponse.json({
          summary: {
            ...summary,
            executiveSummary: `${summary.executiveSummary} (Fell back to local insights after OpenAI error: ${message})`,
          },
          metrics,
          warning: message,
        });
      }
    }

    const summary = buildHeuristicSummary(metrics);
    return NextResponse.json({ summary, metrics });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to analyze report.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function analyzeDocument(document: DocumentContent) {
  if (hasOpenAIKey()) {
    try {
      const summary = await generateOpenAIDocumentSummary(document);
      return NextResponse.json({ summary });
    } catch (error) {
      const summary = buildHeuristicDocumentSummary(document);
      const message =
        error instanceof Error ? error.message : "OpenAI analyze failed";
      return NextResponse.json({
        summary: {
          ...summary,
          executiveSummary: `${summary.executiveSummary} (Fell back to local insights after OpenAI error: ${message})`,
        },
        warning: message,
      });
    }
  }

  const summary = buildHeuristicDocumentSummary(document);
  return NextResponse.json({ summary });
}
