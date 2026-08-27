import OpenAI from "openai";
import { analysisText } from "./document-text";
import { extractDocumentIntelligence } from "./document-extract";
import {
  buildIntelligence,
  compactIntelligence,
  compareBriefToCampaigns,
} from "./intelligence";
import { formatCurrency, formatNumber, formatPercent, formatRatio } from "./metrics";
import type {
  AnalysisSummary,
  ChatAnswer,
  DocumentContent,
  ReportMetrics,
} from "./types";

export function hasOpenAIKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

function getClient(): OpenAI {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function compactMetricsContext(metrics: ReportMetrics): string {
  const { totals, campaigns } = metrics;
  const intel = compactIntelligence(buildIntelligence(metrics));
  const top = [...campaigns]
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 16)
    .map((c) => ({
      campaign: c.campaign,
      spend: c.spend,
      impressions: c.impressions,
      clicks: c.clicks,
      conversions: c.conversions,
      revenue: c.revenue,
      ctr: c.ctr,
      cvr: c.cvr,
      cpc: c.cpc,
      cpa: c.cpa,
      roas: c.roas,
    }));

  return JSON.stringify(
    {
      totals: {
        ...totals,
        revenue: totals.revenueCoverage === "complete" ? totals.revenue : null,
        revenueNote:
          totals.revenueCoverage === "partial"
            ? "Revenue is incomplete across rows. Do not compute or cite blended/account ROAS."
            : totals.revenueCoverage === "none"
              ? "No revenue values in this report."
              : undefined,
        spendLabel: formatCurrency(totals.spend),
        ctrLabel: formatPercent(totals.ctr),
        cvrLabel: formatPercent(totals.cvr),
        cpaLabel: formatCurrency(totals.cpa),
        roasLabel: formatRatio(totals.roas),
        clicksLabel: formatNumber(totals.clicks),
        conversionsLabel: formatNumber(totals.conversions),
      },
      campaigns: top,
      intelligence: intel,
    },
    null,
    2
  );
}

function compactDocumentContext(
  document: DocumentContent,
  companionMetrics?: ReportMetrics | null
): string {
  const extract = extractDocumentIntelligence(document);
  const comparison = companionMetrics
    ? compareBriefToCampaigns(extract, companionMetrics)
    : null;
  return JSON.stringify(
    {
      meta: document.meta,
      truncated: document.truncated,
      extract,
      companionCsv: companionMetrics
        ? {
            note: "CSV metrics below are from a companion campaign export in this session — not from the document. Never invent document metrics.",
            totals: companionMetrics.totals,
            comparison,
          }
        : null,
      text: analysisText(document),
    },
    null,
    2
  );
}

function compactCompanionDocument(document: DocumentContent): string {
  const extract = extractDocumentIntelligence(document);
  return JSON.stringify(
    {
      title: document.meta.title,
      headings: document.meta.headings,
      extract,
    },
    null,
    2
  );
}

const ANALYST_SYSTEM = `You are a performance marketing analyst writing for a growth lead / media buyer.

Use ONLY the provided campaign metrics and the pre-computed intelligence block. Trust those computed ratios (CTR, CVR, CPA, ROAS, spend share, vs-average deltas, reallocations).

Rules:
- Be concrete: name campaigns, cite numbers, state the action (scale / pause / test / protect) with WHY and expected effect.
- Never invent channels, dates, creative, audiences, or industry benchmarks that are not in the data. Inferred channels in the intelligence block are name-based guesses — label them as inferred.
- Never invent missing revenue or blended ROAS. If revenue is partial/none, say CPA is the lens.
- Campaigns with conversions and $0 conversion value are lead/app/unmapped-value — do not treat 0x ROAS as wasted media.
- Reallocation impact is a linear what-if, not a forecast. Say so.
- Do not compare awareness/upper-funnel CPA to retargeting CPA as if they had the same job.
- If volume is thin, say the ratio is directional.
- If a companion brief is provided, compare narrative vs CSV; do not let the brief invent numbers.`;

const DOCUMENT_ANALYST_SYSTEM = `You are a senior marketing analyst reviewing an uploaded document (PDF, Markdown, Word, or text).

Use ONLY the extracted text, metadata, and structured extract provided.
Never invent campaign metrics, spend, CPA, CTR, ROAS, or conversion counts that are not explicitly in the text.
If a companion CSV block is present, you MAY cite those CSV numbers and the comparison notes — still never fabricate document figures.
Summarize goals, KPIs, audiences, channels, constraints, named initiatives, and claims vs evidence (which sentences have numbers).
If numeric campaign metrics are missing from the document, say so and point to the CSV when available.`;

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter(Boolean);
}

function normalizeSummary(parsed: Partial<AnalysisSummary>): AnalysisSummary {
  return {
    executiveSummary: String(parsed.executiveSummary ?? ""),
    keyMetrics: asStringArray(parsed.keyMetrics),
    trends: asStringArray(parsed.trends),
    campaignInsights: asStringArray(parsed.campaignInsights),
    recommendations: asStringArray(parsed.recommendations),
    nextActions: asStringArray(parsed.nextActions),
    flags: asStringArray(parsed.flags),
    followUps: asStringArray(parsed.followUps).slice(0, 4),
    source: "openai",
  };
}

const SUMMARY_JSON_KEYS = `Return JSON with keys:
executiveSummary (string, 3–6 sentences, marketer-grade),
keyMetrics (string[]),
trends (string[] — mix, concentration, funnel, brief-vs-csv if present),
campaignInsights (string[] — per-campaign callouts with action + why),
recommendations (string[] — scale / pause / test / protect with expected effect),
nextActions (string[] — this week, specific),
flags (string[] — data-quality and interpretation caveats),
followUps (string[] — 3 sharp analyst questions a buyer would ask next).`;

export async function generateOpenAISummary(
  metrics: ReportMetrics,
  companionDocument?: DocumentContent | null
): Promise<AnalysisSummary> {
  const client = getClient();
  const context = compactMetricsContext(metrics);
  const briefBlock = companionDocument
    ? `\n\nCompanion brief (narrative only; do not invent metrics from it):\n${compactCompanionDocument(companionDocument)}\nReconcile brief vs CSV using named initiatives and channels.`
    : "";

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: ANALYST_SYSTEM },
      {
        role: "user",
        content: `Analyze this marketing report. Prefer the intelligence block for actions and reallocations; use campaign rows to cite numbers.
${SUMMARY_JSON_KEYS}

Data:
${context}${briefBlock}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty summary.");
  }

  return normalizeSummary(JSON.parse(content) as Partial<AnalysisSummary>);
}

export async function generateOpenAIDocumentSummary(
  document: DocumentContent,
  companionMetrics?: ReportMetrics | null
): Promise<AnalysisSummary> {
  const client = getClient();
  const context = compactDocumentContext(document, companionMetrics);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: DOCUMENT_ANALYST_SYSTEM },
      {
        role: "user",
        content: `Analyze this marketing document.
${SUMMARY_JSON_KEYS}
Put quoted or explicit figures only in keyMetrics. Use campaignInsights for named initiatives and claims vs evidence.

Document:
${context}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty document summary.");
  }

  return normalizeSummary(JSON.parse(content) as Partial<AnalysisSummary>);
}

function normalizeChat(parsed: { answer?: unknown; followUps?: unknown }): ChatAnswer {
  return {
    answer: String(parsed.answer ?? "").trim(),
    followUps: asStringArray(parsed.followUps).slice(0, 3),
    source: "openai",
  };
}

function parseChatPayload(content: string): ChatAnswer {
  try {
    const parsed = JSON.parse(content) as { answer?: unknown; followUps?: unknown };
    const result = normalizeChat(parsed);
    if (result.answer) return result;
  } catch {
    // Model sometimes returns prose despite json_object.
  }
  return { answer: content.trim(), followUps: [], source: "openai" };
}

export async function generateOpenAIChatAnswer(
  question: string,
  metrics: ReportMetrics,
  companionDocument?: DocumentContent | null
): Promise<ChatAnswer> {
  const client = getClient();
  const context = compactMetricsContext(metrics);
  const briefBlock = companionDocument
    ? `\nCompanion brief extract:\n${compactCompanionDocument(companionDocument)}`
    : "";

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `${ANALYST_SYSTEM}
Answer as JSON: {"answer": string, "followUps": string[2-3]}.
The answer should be brief and actionable (2–8 sentences or a short bullet list), cite campaign names and metrics, and refuse if the data cannot support it (especially missing revenue/ROAS).
followUps are the next questions a sharp media buyer would ask.`,
      },
      {
        role: "user",
        content: `Report metrics:\n${context}${briefBlock}\n\nQuestion: ${question}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("OpenAI returned an empty chat answer.");
  }
  return parseChatPayload(content);
}

export async function generateOpenAIDocumentChatAnswer(
  question: string,
  document: DocumentContent,
  companionMetrics?: ReportMetrics | null
): Promise<ChatAnswer> {
  const client = getClient();
  const context = compactDocumentContext(document, companionMetrics);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `${DOCUMENT_ANALYST_SYSTEM}
Answer as JSON: {"answer": string, "followUps": string[2-3]}.
The answer should be brief and actionable (2–8 sentences or a short bullet list).
Refuse politely if the document cannot support an answer. Never invent metrics.`,
      },
      {
        role: "user",
        content: `Document context:\n${context}\n\nQuestion: ${question}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("OpenAI returned an empty chat answer.");
  }
  return parseChatPayload(content);
}
