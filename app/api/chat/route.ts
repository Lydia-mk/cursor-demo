import { NextResponse } from "next/server";
import { guardApiRequest, publicErrorMessage } from "@/lib/api-guard";
import { answerHeuristicDocumentChat } from "@/lib/document-insights";
import { answerHeuristicChat } from "@/lib/insights";
import { MAX_QUESTION_CHARS } from "@/lib/limits";
import { computeReportMetrics } from "@/lib/metrics";
import {
  generateOpenAIChatAnswer,
  generateOpenAIDocumentChatAnswer,
  hasOpenAIKey,
} from "@/lib/openai";
import { normalizeDocumentContent } from "@/lib/document-text";
import { normalizeCampaignRows } from "@/lib/validate-rows";
import type { DocumentContent } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = guardApiRequest(request, "chat");
  if (blocked) return blocked;

  try {
    const body = (await request.json()) as {
      question?: string;
      kind?: "csv" | "document";
      rows?: unknown;
      document?: unknown;
    };

    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json(
        { error: "Provide a question." },
        { status: 400 }
      );
    }
    if (question.length > MAX_QUESTION_CHARS) {
      return NextResponse.json(
        {
          error: `Question too long (max ${MAX_QUESTION_CHARS.toLocaleString()} characters).`,
        },
        { status: 400 }
      );
    }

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
      return await chatDocument(question, normalizedDoc.document);
    }

    const normalized = normalizeCampaignRows(body.rows);
    if ("error" in normalized) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    const metrics = computeReportMetrics(normalized.rows);

    if (hasOpenAIKey()) {
      try {
        const answer = await generateOpenAIChatAnswer(question, metrics);
        return NextResponse.json({ answer, source: "openai" as const });
      } catch (error) {
        console.error("OpenAI chat failed:", error);
        const answer = answerHeuristicChat(question, metrics);
        return NextResponse.json({
          answer,
          source: "heuristic" as const,
          warning: "openai_fallback",
        });
      }
    }

    const answer = answerHeuristicChat(question, metrics);
    return NextResponse.json({ answer, source: "heuristic" as const });
  } catch (error) {
    return NextResponse.json(
      { error: publicErrorMessage(error, "Failed to answer question.") },
      { status: 500 }
    );
  }
}

async function chatDocument(question: string, document: DocumentContent) {
  if (hasOpenAIKey()) {
    try {
      const answer = await generateOpenAIDocumentChatAnswer(question, document);
      return NextResponse.json({ answer, source: "openai" as const });
    } catch (error) {
      console.error("OpenAI document chat failed:", error);
      const answer = answerHeuristicDocumentChat(question, document);
      return NextResponse.json({
        answer,
        source: "heuristic" as const,
        warning: "openai_fallback",
      });
    }
  }

  const answer = answerHeuristicDocumentChat(question, document);
  return NextResponse.json({ answer, source: "heuristic" as const });
}
