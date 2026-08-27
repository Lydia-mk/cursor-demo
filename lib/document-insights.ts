import { analysisText, countWords } from "./document-text";
import type { AnalysisSummary, DocumentContent } from "./types";

const MARKETING_KEYWORDS: { key: string; label: string; pattern: RegExp }[] = [
  { key: "budget", label: "budget", pattern: /\bbudgets?\b/gi },
  { key: "spend", label: "spend", pattern: /\b(spend|spending|ad spend)\b/gi },
  { key: "cpa", label: "CPA", pattern: /\bcpa\b/gi },
  { key: "ctr", label: "CTR", pattern: /\bctr\b/gi },
  { key: "roas", label: "ROAS", pattern: /\broas\b/gi },
  { key: "cpc", label: "CPC", pattern: /\bcpc\b/gi },
  { key: "campaign", label: "campaign", pattern: /\bcampaigns?\b/gi },
  { key: "conversion", label: "conversion", pattern: /\bconversions?\b/gi },
  { key: "impression", label: "impression", pattern: /\bimpressions?\b/gi },
  { key: "click", label: "click", pattern: /\bclicks?\b/gi },
  { key: "revenue", label: "revenue", pattern: /\brevenue\b/gi },
  { key: "roi", label: "ROI", pattern: /\broi\b/gi },
];

function keywordHits(text: string): { label: string; count: number }[] {
  return MARKETING_KEYWORDS.map(({ label, pattern }) => ({
    label,
    count: (text.match(pattern) || []).length,
  }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count);
}

function stripMarkdownNoise(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstSentences(text: string, max = 2): string {
  const cleaned = stripMarkdownNoise(text);
  if (!cleaned) return "No extractable text was found in this document.";
  const parts = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  return parts.slice(0, max).join(" ");
}

function snippetAround(text: string, term: string, radius = 90): string | null {
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx < 0) return null;
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + term.length + radius);
  let snip = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (start > 0) snip = `…${snip}`;
  if (end < text.length) snip = `${snip}…`;
  return snip;
}

export function buildHeuristicDocumentSummary(
  document: DocumentContent
): AnalysisSummary {
  const text = analysisText(document);
  const { meta } = document;
  const headings = meta.headings ?? [];
  const hits = keywordHits(text);
  const formatLabel = String(meta.format ?? "txt").toUpperCase();
  const analyzedWords = countWords(text);

  const keyMetrics = [
    `${formatLabel} document · ${analyzedWords.toLocaleString()} words in the analyzed extract · ${text.length.toLocaleString()} characters`,
    meta.pageCount
      ? `${meta.pageCount} page${meta.pageCount === 1 ? "" : "s"} detected`
      : `${headings.length || 0} heading${headings.length === 1 ? "" : "s"} detected`,
    hits.length
      ? `Marketing keyword hits: ${hits
          .slice(0, 5)
          .map((h) => `${h.label} (${h.count})`)
          .join(", ")}`
      : "No common marketing KPI keywords detected in the extract",
  ];

  const trends: string[] = [];
  if (meta.title) {
    trends.push(`Document appears focused on “${meta.title}”.`);
  }
  if (analyzedWords < 120) {
    trends.push("Extract is short — insights will be limited until more content is available.");
  } else if (analyzedWords > 2500) {
    trends.push("Long-form document; summary focuses on headings and marketing keyword clusters.");
  } else {
    trends.push("Mid-length brief suitable for a quick marketing read-through.");
  }
  if (hits[0]) {
    trends.push(
      `Strongest signal in the text: “${hits[0].label}” mentioned ${hits[0].count} time${hits[0].count === 1 ? "" : "s"}.`
    );
  }

  const campaignInsights = headings.slice(0, 6).map((h) => `Section: ${h}`);
  if (campaignInsights.length === 0) {
    campaignInsights.push(
      `Opening: ${firstSentences(text, 1).slice(0, 220)}${text.length > 220 ? "…" : ""}`
    );
  }
  hits.slice(0, 3).forEach((h) => {
    const snip = snippetAround(text, h.label);
    if (snip) {
      campaignInsights.push(`${h.label.toUpperCase()} context: ${snip}`);
    }
  });

  const recommendations: string[] = [];
  if (hits.some((h) => h.label === "budget" || h.label === "spend")) {
    recommendations.push(
      "Pull any budget/spend figures into a CSV campaign export for precise CPA/ROAS math."
    );
  }
  if (hits.some((h) => ["CPA", "CTR", "ROAS", "CPC"].includes(h.label))) {
    recommendations.push(
      "Cross-check KPI mentions in this doc against live platform numbers before reallocating spend."
    );
  }
  if (headings.length >= 3) {
    recommendations.push(
      `Use the section structure (${headings.slice(0, 3).join(" · ")}) as an outline for stakeholder follow-ups.`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      "Ask the chat for a grounded summary of themes, or upload a campaign CSV for metric-level analysis."
    );
  }

  const nextActions = [
    "Generate (or refresh) this summary after major edits to the source doc.",
    "Ask chat: what recommendations or risks does this document call out?",
    document.truncated
      ? "Note: extracted text was truncated for browser storage — re-upload if you need the full document context."
      : "If you have campaign-level numbers, upload a CSV alongside this narrative brief.",
  ];

  const executiveSummary = [
    `Parsed ${formatLabel} “${meta.title ?? "untitled"}” with ${meta.wordCount.toLocaleString()} words`,
    meta.pageCount ? ` across ${meta.pageCount} pages` : "",
    ". ",
    firstSentences(text, 2),
    hits.length
      ? ` Marketing themes detected: ${hits
          .slice(0, 4)
          .map((h) => h.label)
          .join(", ")}.`
      : " Treat this as a narrative brief rather than a metrics export.",
  ].join("");

  return {
    executiveSummary,
    keyMetrics,
    trends: trends.slice(0, 5),
    campaignInsights: campaignInsights.slice(0, 6),
    recommendations: recommendations.slice(0, 5),
    nextActions: nextActions.slice(0, 4),
    source: "heuristic",
  };
}

export function answerHeuristicDocumentChat(
  question: string,
  document: DocumentContent
): string {
  const q = question.toLowerCase();
  const text = analysisText(document);
  const { meta } = document;
  const headings = meta.headings ?? [];
  const hits = keywordHits(text);
  const words = countWords(text);

  if (
    q.includes("summary") ||
    q.includes("about") ||
    q.includes("overview") ||
    q.includes("ceo") ||
    q.includes("executive")
  ) {
    return [
      `Document overview (${meta.format.toUpperCase()}): “${meta.title ?? "untitled"}”.`,
      `${words.toLocaleString()} words` +
        (meta.pageCount ? `, ${meta.pageCount} pages` : "") +
        ".",
      firstSentences(text, 3),
      hits.length
        ? ` Keyword focus: ${hits
            .slice(0, 5)
            .map((h) => `${h.label} (${h.count})`)
            .join(", ")}.`
        : "",
    ]
      .join(" ")
      .trim();
  }

  if (
    q.includes("heading") ||
    q.includes("section") ||
    q.includes("outline") ||
    q.includes("structure")
  ) {
    if (headings.length === 0) {
      return "No clear headings were detected in the extract. Try asking for a summary or for specific keywords like budget or CPA.";
    }
    return `Detected sections:\n${headings.map((h) => `• ${h}`).join("\n")}`;
  }

  if (
    q.includes("kpi") ||
    q.includes("metric") ||
    q.includes("cpa") ||
    q.includes("ctr") ||
    q.includes("roas") ||
    q.includes("budget") ||
    q.includes("spend")
  ) {
    if (hits.length === 0) {
      return "I don’t see common marketing KPI keywords (budget, CPA, CTR, ROAS, campaign, spend) in the extracted text. Upload a campaign CSV for numeric metrics.";
    }
    const lines = hits.slice(0, 6).map((h) => {
      const snip = snippetAround(text, h.label);
      return `• ${h.label} ×${h.count}${snip ? ` — ${snip}` : ""}`;
    });
    return `Marketing signals found in the document (not computed campaign metrics):\n${lines.join(
      "\n"
    )}\n\nThese are keyword hits from the narrative — not live platform numbers.`;
  }

  if (
    q.includes("recommend") ||
    q.includes("action") ||
    q.includes("next") ||
    q.includes("should")
  ) {
    const summary = buildHeuristicDocumentSummary(document);
    return [
      summary.recommendations.map((r) => `• ${r}`).join("\n"),
      "",
      "Next actions:",
      summary.nextActions.map((r) => `• ${r}`).join("\n"),
    ].join("\n");
  }

  // Keyword search in document
  const terms = q
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 3)
    .slice(0, 5);

  for (const term of terms) {
    const snip = snippetAround(text, term, 120);
    if (snip) {
      return `From the document (match for “${term}”):\n${snip}\n\nAsk for a summary or KPI keywords if you want a broader read.`;
    }
  }

  return [
    `I can only answer from the extracted text of “${meta.title ?? "this document"}” (${words.toLocaleString()} words).`,
    firstSentences(text, 2),
    " Try asking for a summary, sections/headings, or which KPIs are mentioned.",
  ]
    .join(" ")
    .trim();
}
