import { NextResponse } from "next/server";
import { answerHeuristicDocumentChat } from "@/lib/document-insights";
import { answerHeuristicChat } from "@/lib/insights";
import { computeReportMetrics } from "@/lib/metrics";
import {
  generateOpenAIChatAnswer,
  generateOpenAIDocumentChatAnswer,
  hasOpenAIKey,
} from "@/lib/openai";
import type { CampaignRow, DocumentContent } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      kind?: "csv" | "document";
      rows?: CampaignRow[];
      document?: DocumentContent;
    };

    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json(
        { error: "Provide a question." },
        { status: 400 }
      );
    }

    const kind =
      body.kind ??
      (body.document ? "document" : body.rows?.length ? "csv" : undefined);

    if (kind === "document") {
      if (!body.document?.text?.trim()) {
        return NextResponse.json(
          { error: "Provide document content as chat context." },
          { status: 400 }
        );
      }
      return chatDocument(question, body.document);
    }

    if (!body.rows?.length) {
      return NextResponse.json(
        { error: "Provide campaign rows as chat context." },
        { status: 400 }
      );
    }

    const metrics = computeReportMetrics(body.rows);

    if (hasOpenAIKey()) {
      try {
        const answer = await generateOpenAIChatAnswer(question, metrics);
        return NextResponse.json({ answer, source: "openai" as const });
      } catch (error) {
        const answer = answerHeuristicChat(question, metrics);
        const message =
          error instanceof Error ? error.message : "OpenAI chat failed";
        return NextResponse.json({
          answer: `${answer}\n\n_(Local fallback after OpenAI error: ${message})_`,
          source: "heuristic" as const,
          warning: message,
        });
      }
    }

    const answer = answerHeuristicChat(question, metrics);
    return NextResponse.json({ answer, source: "heuristic" as const });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to answer question.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function chatDocument(question: string, document: DocumentContent) {
  if (hasOpenAIKey()) {
    try {
      const answer = await generateOpenAIDocumentChatAnswer(question, document);
      return NextResponse.json({ answer, source: "openai" as const });
    } catch (error) {
      const answer = answerHeuristicDocumentChat(question, document);
      const message =
        error instanceof Error ? error.message : "OpenAI chat failed";
      return NextResponse.json({
        answer: `${answer}\n\n_(Local fallback after OpenAI error: ${message})_`,
        source: "heuristic" as const,
        warning: message,
      });
    }
  }

  const answer = answerHeuristicDocumentChat(question, document);
  return NextResponse.json({ answer, source: "heuristic" as const });
}
