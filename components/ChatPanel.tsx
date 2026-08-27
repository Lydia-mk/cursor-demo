"use client";

import { useMemo, useState, type FormEvent } from "react";
import { apiHeaders } from "@/lib/api-client";
import { computeReportMetrics } from "@/lib/metrics";
import { buildIntelligence, suggestedCsvFollowUps } from "@/lib/intelligence";
import { extractDocumentIntelligence, suggestedDocumentFollowUps } from "@/lib/document-extract";
import type {
  CampaignRow,
  ChatMessage,
  DocumentContent,
  ReportKind,
  ReportState,
} from "@/lib/types";

const CSV_FALLBACK_EXAMPLES = [
  "Where should we reallocate budget this week?",
  "Which campaigns should we pause or cap?",
  "Give me a CEO summary of this report.",
];

const DOC_FALLBACK_EXAMPLES = [
  "What is this document about?",
  "Which claims have numbers versus opinion?",
  "How does this brief compare to the campaign CSV?",
];

interface ChatPanelProps {
  kind: ReportKind;
  rows?: CampaignRow[];
  document?: DocumentContent;
  companion?: ReportState | null;
}

export default function ChatPanel({
  kind,
  rows = [],
  document,
  companion = null,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const examples = useMemo(() => {
    if (kind === "document" && document) {
      return suggestedDocumentFollowUps(extractDocumentIntelligence(document));
    }
    if (kind === "csv" && rows.length) {
      return suggestedCsvFollowUps(buildIntelligence(computeReportMetrics(rows)));
    }
    return kind === "document" ? DOC_FALLBACK_EXAMPLES : CSV_FALLBACK_EXAMPLES;
  }, [kind, document, rows]);

  const canAsk =
    kind === "csv" ? rows.length > 0 : Boolean(document?.text?.trim());

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setError(null);
    setNotice(null);
    setLoading(true);
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");

    try {
      const companionPayload =
        companion?.kind === "csv"
          ? { companionRows: companion.rows }
          : companion?.kind === "document"
            ? { companionDocument: companion.document }
            : {};

      const body =
        kind === "document"
          ? { kind: "document" as const, question: trimmed, document, ...companionPayload }
          : { kind: "csv" as const, question: trimmed, rows, ...companionPayload };

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: apiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        answer?: string;
        followUps?: string[];
        error?: string;
        warning?: string;
        source?: "openai" | "heuristic";
      };
      if (!res.ok || !data.answer) {
        throw new Error(data.error || "Chat failed.");
      }
      if (data.warning === "openai_fallback") {
        setNotice(
          "OpenAI was unavailable — answering with local heuristics instead."
        );
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer as string,
          followUps: data.followUps ?? [],
        },
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Chat failed.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };

  const lastFollowUps = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.followUps?.length)?.followUps;

  return (
    <section className="flex h-full min-h-[420px] flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)]/90 p-5">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--ink)]">
          Ask the report
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {kind === "document"
            ? "Grounded Q&A over the extracted document text."
            : "Grounded Q&A over the campaigns you uploaded."}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {examples.map((example) => (
          <button
            key={example}
            type="button"
            disabled={loading || !canAsk}
            onClick={() => void ask(example)}
            className="rounded-lg border border-[var(--line)] bg-[var(--mist)]/50 px-3 py-1.5 text-left text-xs text-[var(--ink)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            {example}
          </button>
        ))}
      </div>

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-xl bg-[var(--mist)]/35 p-3">
        {messages.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            {kind === "document"
              ? "Try an example prompt, or ask about goals, claims vs evidence, or the CSV in this session."
              : "Try an example prompt, or ask about reallocations, funnel (CTR vs CVR), or a CEO summary."}
          </p>
        )}
        {messages.map((msg, idx) => (
          <div
            key={`${msg.role}-${idx}`}
            className={[
              "max-w-[95%] rounded-xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap",
              msg.role === "user"
                ? "ml-auto bg-[var(--ink)] text-[var(--cream)]"
                : "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]",
            ].join(" ")}
          >
            {msg.content}
          </div>
        ))}
        {loading && (
          <p className="text-xs text-[var(--muted)]">
            {kind === "document"
              ? "Thinking from your document…"
              : "Thinking from your metrics…"}
          </p>
        )}
      </div>

      {lastFollowUps && lastFollowUps.length > 0 && !loading && (
        <div className="mt-3 flex flex-wrap gap-2">
          {lastFollowUps.map((followUp) => (
            <button
              key={followUp}
              type="button"
              disabled={!canAsk}
              onClick={() => void ask(followUp)}
              className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-left text-xs text-[var(--accent-deep)] transition hover:border-[var(--accent)] disabled:opacity-50"
            >
              {followUp}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="mt-3 text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          {notice}
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-4 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            kind === "document"
              ? "Ask about goals, claims, or the CSV comparison…"
              : "Ask about reallocations, pause list, or a CEO brief…"
          }
          disabled={loading || !canAsk}
          className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-white/70 px-3 py-2 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] placeholder:text-[var(--muted)] focus:ring-2 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || !canAsk}
          className="rounded-lg bg-[var(--accent-deep)] px-4 py-2 text-sm font-medium text-[var(--cream)] transition hover:bg-[var(--ink)] disabled:opacity-50"
        >
          Ask
        </button>
      </form>
    </section>
  );
}
