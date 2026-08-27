import OpenAI from "openai";
import { analysisText } from "./document-text";
import { formatCurrency, formatNumber, formatPercent, formatRatio } from "./metrics";
import type { AnalysisSummary, DocumentContent, ReportMetrics } from "./types";

export function hasOpenAIKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

function getClient(): OpenAI {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function compactMetricsContext(metrics: ReportMetrics): string {
  const { totals, campaigns } = metrics;
  const top = [...campaigns]
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 12)
    .map((c) => ({
      campaign: c.campaign,
      spend: c.spend,
      impressions: c.impressions,
      clicks: c.clicks,
      conversions: c.conversions,
      revenue: c.revenue,
      ctr: c.ctr,
      cpc: c.cpc,
      cpa: c.cpa,
      roas: c.roas,
    }));

  return JSON.stringify(
    {
      totals: {
        ...totals,
        revenue:
          totals.revenueCoverage === "complete" ? totals.revenue : null,
        revenueNote:
          totals.revenueCoverage === "partial"
            ? "Revenue is incomplete across rows. Do not compute or cite blended/account ROAS."
            : totals.revenueCoverage === "none"
              ? "No revenue values in this report."
              : undefined,
        spendLabel: formatCurrency(totals.spend),
        ctrLabel: formatPercent(totals.ctr),
        cpaLabel: formatCurrency(totals.cpa),
        roasLabel: formatRatio(totals.roas),
        clicksLabel: formatNumber(totals.clicks),
        conversionsLabel: formatNumber(totals.conversions),
      },
      campaigns: top,
    },
    null,
    2
  );
}

function compactDocumentContext(document: DocumentContent): string {
  return JSON.stringify(
    {
      meta: document.meta,
      truncated: document.truncated,
      text: analysisText(document),
    },
    null,
    2
  );
}

const ANALYST_SYSTEM = `You are a senior marketing analyst. Use ONLY the provided campaign metrics.
Be concrete: name campaigns and cite numbers. Do not invent channels, dates, or benchmarks not in the data.
If data is insufficient for a claim, say so briefly.`;

const DOCUMENT_ANALYST_SYSTEM = `You are a senior marketing analyst reviewing an uploaded document (PDF, Markdown, Word, or text).
Use ONLY the extracted text and metadata provided. Do not invent campaign metrics, spend figures, or KPIs that are not present in the text.
If the document is narrative, summarize themes, recommendations, and risks grounded in quotes or clear paraphrases.
If numeric campaign metrics are missing, say so and suggest uploading a CSV for metric math.`;

function normalizeSummary(parsed: Partial<AnalysisSummary>): AnalysisSummary {
  return {
    executiveSummary: String(parsed.executiveSummary ?? ""),
    keyMetrics: asStringArray(parsed.keyMetrics),
    trends: asStringArray(parsed.trends),
    campaignInsights: asStringArray(parsed.campaignInsights),
    recommendations: asStringArray(parsed.recommendations),
    nextActions: asStringArray(parsed.nextActions),
    source: "openai",
  };
}

export async function generateOpenAISummary(
  metrics: ReportMetrics
): Promise<AnalysisSummary> {
  const client = getClient();
  const context = compactMetricsContext(metrics);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: ANALYST_SYSTEM },
      {
        role: "user",
        content: `Analyze this marketing report and return JSON with keys:
executiveSummary (string),
keyMetrics (string[]),
trends (string[]),
campaignInsights (string[]),
recommendations (string[]),
nextActions (string[]).

Data:
${context}`,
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
  document: DocumentContent
): Promise<AnalysisSummary> {
  const client = getClient();
  const context = compactDocumentContext(document);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: DOCUMENT_ANALYST_SYSTEM },
      {
        role: "user",
        content: `Analyze this marketing document and return JSON with keys:
executiveSummary (string),
keyMetrics (string[] — document stats / explicit figures found, not invented),
trends (string[] — themes and narrative patterns),
campaignInsights (string[] — section or claim callouts grounded in the text),
recommendations (string[]),
nextActions (string[]).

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

export async function generateOpenAIChatAnswer(
  question: string,
  metrics: ReportMetrics
): Promise<string> {
  const client = getClient();
  const context = compactMetricsContext(metrics);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: `${ANALYST_SYSTEM}
Answer briefly and actionably (2–8 sentences or a short bullet list).
Refuse politely if the data cannot support an answer.`,
      },
      {
        role: "user",
        content: `Report metrics:\n${context}\n\nQuestion: ${question}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("OpenAI returned an empty chat answer.");
  }
  return content;
}

export async function generateOpenAIDocumentChatAnswer(
  question: string,
  document: DocumentContent
): Promise<string> {
  const client = getClient();
  const context = compactDocumentContext(document);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: `${DOCUMENT_ANALYST_SYSTEM}
Answer briefly and actionably (2–8 sentences or a short bullet list).
Refuse politely if the document cannot support an answer.`,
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
  return content;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter(Boolean);
}
