import { compareBriefToCampaigns } from "./intelligence";
import { extractDocumentIntelligence, suggestedDocumentFollowUps } from "./document-extract";
import { analysisText, countWords } from "./document-text";
import { formatCurrency, formatPercent, formatRatio } from "./metrics";
import type {
  AnalysisSummary,
  ChatAnswer,
  DocumentContent,
  ReportMetrics,
} from "./types";

function firstSentences(text: string, max = 2): string {
  const cleaned = text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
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

function comparisonLines(metrics: ReportMetrics | null, extract: ReturnType<typeof extractDocumentIntelligence>): string[] {
  if (!metrics) return [];
  const comparison = compareBriefToCampaigns(extract, metrics);
  const lines: string[] = [];
  comparison.aligned.forEach((item) => lines.push(item));
  comparison.tensions.forEach((item) => lines.push(item));
  if (comparison.namedInBriefOnly.length) {
    lines.push(
      `Brief names ${comparison.namedInBriefOnly.join(", ")} — not found as campaign names in the CSV. Do not invent metrics for them.`
    );
  }
  if (comparison.topCsvUnmentioned.length) {
    lines.push(
      `CSV spend leaders not named in this brief: ${comparison.topCsvUnmentioned.join(", ")}.`
    );
  }
  return lines;
}

export function buildHeuristicDocumentSummary(
  document: DocumentContent,
  companionMetrics?: ReportMetrics | null
): AnalysisSummary {
  const text = analysisText(document);
  const { meta } = document;
  const headings = meta.headings ?? [];
  const extract = extractDocumentIntelligence(document);
  const formatLabel = String(meta.format ?? "txt").toUpperCase();
  const analyzedWords = countWords(text);
  const compared = comparisonLines(companionMetrics ?? null, extract);

  const keyMetrics = [
    `${formatLabel} document · ${analyzedWords.toLocaleString()} words in the analyzed extract`,
    meta.pageCount
      ? `${meta.pageCount} page${meta.pageCount === 1 ? "" : "s"} detected`
      : `${headings.length || 0} heading${headings.length === 1 ? "" : "s"} detected`,
    extract.kpis.length
      ? `KPI mentions (from text, not computed): ${extract.kpis
          .slice(0, 6)
          .map((k) => `${k.name}${k.hasNumber ? " (figure nearby)" : " (no figure)"}`)
          .join(", ")}`
      : "No common marketing KPI keywords detected in the extract",
  ];
  if (extract.namedCampaigns.length) {
    keyMetrics.push(`Named initiatives: ${extract.namedCampaigns.join(", ")}`);
  }

  const trends: string[] = [];
  if (meta.title) trends.push(`Document appears focused on “${meta.title}”.`);
  if (analyzedWords < 120) {
    trends.push("Extract is short — insights will be limited until more content is available.");
  }
  if (extract.channels.length) {
    trends.push(`Channels referenced: ${extract.channels.join(", ")}.`);
  }
  if (extract.audiences.length) {
    trends.push(`Audience / targeting language: ${extract.audiences.join(", ")}.`);
  }
  const unsupported = extract.claims.filter((c) => !c.hasEvidence);
  const evidenced = extract.claims.filter((c) => c.hasEvidence);
  if (unsupported.length) {
    trends.push(
      `${unsupported.length} KPI/efficiency claim${unsupported.length === 1 ? "" : "s"} lack a number in the sentence — treat as qualitative until the CSV is attached.`
    );
  }
  if (evidenced.length) {
    trends.push(`Claims with a nearby figure: ${evidenced.length}.`);
  }
  compared.forEach((line) => trends.push(line));

  const campaignInsights: string[] = [];
  extract.goals.forEach((g) => campaignInsights.push(`Goal/objective: ${g}`));
  extract.namedCampaigns.forEach((name) => campaignInsights.push(`Named in brief: ${name}`));
  extract.constraints.slice(0, 3).forEach((c) => campaignInsights.push(`Constraint/risk: ${c}`));
  headings.slice(0, 4).forEach((h) => campaignInsights.push(`Section: ${h}`));
  if (campaignInsights.length === 0) {
    campaignInsights.push(`Opening: ${firstSentences(text, 1).slice(0, 220)}`);
  }

  const recommendations = [
    ...extract.inDocRecommendations.slice(0, 3),
    extract.kpis.some((k) => !k.hasNumber)
      ? "Do not treat KPI words as targets — this extract does not contain computed campaign metrics."
      : "Cross-check every figure in this doc against the platform export before reallocating.",
    companionMetrics
      ? "Use the brief-vs-CSV notes above for the readout; keep narrative claims tied to named campaigns that actually appear in the export."
      : "Upload the matching campaign CSV in this session to compare the brief against live ratios.",
  ];

  const flags = [
    "Heuristic document analysis never invents spend, CPA, CTR, or ROAS. Any number below is quoted or absent.",
    ...extract.claims
      .filter((c) => !c.hasEvidence)
      .slice(0, 3)
      .map((c) => `Unquantified claim: ${c.claim}`),
    document.truncated
      ? "Extracted text was truncated for browser storage — analysis used the stored extract only."
      : "",
  ].filter(Boolean);

  const nextActions = [
    companionMetrics
      ? "Generate the CSV summary too and take reallocations from the numbers, constraints from this brief."
      : "Export campaign metrics to CSV and load them in this Hub session for CPA/ROAS math.",
    extract.namedCampaigns[0]
      ? `Ask chat what the brief says about ${extract.namedCampaigns[0]} — then verify against the CSV.`
      : "Ask chat which recommendations or risks the document actually states.",
    "Brief creative only on claims that are either quoted here or backed by the CSV.",
  ];

  const executiveSummary = [
    `Parsed ${formatLabel} “${meta.title ?? "untitled"}” with ${meta.wordCount.toLocaleString()} words`,
    meta.pageCount ? ` across ${meta.pageCount} pages` : "",
    ". ",
    firstSentences(text, 2),
    extract.channels.length ? ` Channels referenced: ${extract.channels.slice(0, 5).join(", ")}.` : "",
    extract.namedCampaigns.length
      ? ` Initiatives named: ${extract.namedCampaigns.join(", ")}.`
      : " No campaign names were clearly labeled; treat this as a narrative brief, not a metrics export.",
    compared[0] ? ` ${compared[0]}` : "",
  ].join("");

  return {
    executiveSummary,
    keyMetrics,
    trends: trends.slice(0, 6),
    campaignInsights: campaignInsights.slice(0, 8),
    recommendations: recommendations.filter(Boolean).slice(0, 6),
    nextActions: nextActions.slice(0, 4),
    flags,
    followUps: suggestedDocumentFollowUps(extract),
    source: "heuristic",
  };
}

export function answerHeuristicDocumentChat(
  question: string,
  document: DocumentContent,
  companionMetrics?: ReportMetrics | null
): ChatAnswer {
  const q = question.toLowerCase();
  const text = analysisText(document);
  const { meta } = document;
  const headings = meta.headings ?? [];
  const extract = extractDocumentIntelligence(document);
  const followUps = suggestedDocumentFollowUps(extract);
  const words = countWords(text);

  if (/\b(compare|csv|campaign report|aligned|tension|numbers)\b/.test(q)) {
    if (!companionMetrics) {
      return {
        answer:
          "There is no campaign CSV in this browser session to compare against. Load a CSV (or the sample) and ask again — I will not invent metrics from this narrative.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = comparisonLines(companionMetrics, extract);
    const totals = companionMetrics.totals;
    return {
      answer: [
        `Companion CSV in this session: ${totals.campaignCount} campaigns, ${formatCurrency(totals.spend)} spend, CPA ${formatCurrency(totals.cpa)}, CTR ${formatPercent(totals.ctr)}${
          totals.roas !== null ? `, ROAS ${formatRatio(totals.roas)}` : " (no blended ROAS)"
        }.`,
        lines.length ? `\n${lines.map((l) => `• ${l}`).join("\n")}` : "\nNo named overlap jumped out; ask about a specific channel.",
        "\nDocument text still does not produce campaign metrics — the ratios above come only from the CSV.",
      ].join(" "),
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(summary|about|overview|ceo|executive)\b/.test(q)) {
    return {
      answer: [
        `Document overview (${meta.format.toUpperCase()}): “${meta.title ?? "untitled"}”.`,
        `${words.toLocaleString()} words` + (meta.pageCount ? `, ${meta.pageCount} pages` : "") + ".",
        firstSentences(text, 3),
        extract.namedCampaigns.length
          ? ` Named initiatives: ${extract.namedCampaigns.join(", ")}.`
          : "",
        extract.channels.length ? ` Channels: ${extract.channels.join(", ")}.` : "",
      ]
        .join(" ")
        .trim(),
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(heading|section|outline|structure)\b/.test(q)) {
    if (headings.length === 0) {
      return {
        answer:
          "No clear headings were detected in the extract. Try asking for goals, named campaigns, or which claims have numbers.",
        followUps,
        source: "heuristic",
      };
    }
    return {
      answer: `Detected sections:\n${headings.map((h) => `• ${h}`).join("\n")}`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(goal|objective|audience|channel|constraint|risk)\b/.test(q)) {
    const lines = [
      extract.goals.length ? `Goals:\n${extract.goals.map((g) => `• ${g}`).join("\n")}` : "",
      extract.audiences.length ? `Audiences: ${extract.audiences.join(", ")}` : "",
      extract.channels.length ? `Channels: ${extract.channels.join(", ")}` : "",
      extract.constraints.length
        ? `Constraints/risks:\n${extract.constraints.map((c) => `• ${c}`).join("\n")}`
        : "",
    ].filter(Boolean);
    return {
      answer:
        lines.length > 0
          ? lines.join("\n\n")
          : "I don’t see clear goal/audience/channel language. Ask for a summary or KPI mentions.",
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(claim|evidence|unquantif)\b/.test(q)) {
    if (extract.claims.length === 0) {
      return {
        answer: "No clear KPI/efficiency claims were extracted. Ask for a summary instead.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = extract.claims.map(
      (c) => `• ${c.hasEvidence ? "Has a figure" : "No figure in sentence"} — ${c.claim}`
    );
    return {
      answer: `Claims vs evidence in the extract:\n${lines.join(
        "\n"
      )}\n\nI will not turn unquantified claims into CPA/ROAS targets.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(kpi|metric|cpa|ctr|roas|budget|spend)\b/.test(q)) {
    if (extract.kpis.length === 0) {
      return {
        answer:
          "I don’t see common marketing KPI keywords in the extracted text. Upload a campaign CSV for numeric metrics — I will not invent them.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = extract.kpis.map((k) => {
      return `• ${k.name}${k.hasNumber ? "" : " (no number beside the mention)"} — ${k.snippet}`;
    });
    return {
      answer: `KPI language found in the document (quoted, not computed):\n${lines.join(
        "\n"
      )}\n\nThese are not live platform numbers.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(recommend|action|next|should)\b/.test(q)) {
    const summary = buildHeuristicDocumentSummary(document, companionMetrics);
    return {
      answer: [
        summary.recommendations.map((r) => `• ${r}`).join("\n"),
        "",
        "Next actions:",
        summary.nextActions.map((r) => `• ${r}`).join("\n"),
      ].join("\n"),
      followUps,
      source: "heuristic",
    };
  }

  const terms = q
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 3)
    .slice(0, 5);

  for (const term of terms) {
    const snip = snippetAround(text, term, 120);
    if (snip) {
      return {
        answer: `From the document (match for “${term}”):\n${snip}\n\nAsk for goals, claims vs evidence, or a CSV comparison if you want a broader read.`,
        followUps,
        source: "heuristic",
      };
    }
  }

  return {
    answer: [
      `I can only answer from the extracted text of “${meta.title ?? "this document"}” (${words.toLocaleString()} words).`,
      firstSentences(text, 2),
      " Try asking for goals, named campaigns, claims vs evidence, or a comparison to the CSV in this session.",
    ]
      .join(" ")
      .trim(),
    followUps,
    source: "heuristic",
  };
}
