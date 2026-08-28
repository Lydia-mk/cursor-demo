import { analysisText } from "./document-text";
import type { DocumentContent, DocumentExtract, DocumentKpiMention } from "./types";

const KPI_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "CPA", pattern: /\bcpa\b/i },
  { name: "CTR", pattern: /\bctr\b/i },
  { name: "ROAS", pattern: /\broas\b/i },
  { name: "CPC", pattern: /\bcpc\b/i },
  { name: "CPM", pattern: /\bcpm\b/i },
  { name: "budget", pattern: /\bbudgets?\b/i },
  { name: "spend", pattern: /\b(ad spend|spend|spending)\b/i },
  { name: "ROAS/ROI", pattern: /\broi\b/i },
  { name: "conversion", pattern: /\bconversions?\b/i },
];

const CHANNEL_WORDS = [
  "search",
  "branded search",
  "non-brand",
  "social",
  "meta",
  "facebook",
  "instagram",
  "tiktok",
  "linkedin",
  "display",
  "video",
  "youtube",
  "retargeting",
  "prospecting",
  "email",
  "paid media",
  "programmatic",
];

const AUDIENCE_WORDS = [
  "lookalike",
  "retargeting",
  "remarketing",
  "interest targeting",
  "broad interest",
  "cart abandon",
  "in-market",
  "first-party",
  "crm",
  "ugc",
];

function unique(items: string[], limit = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item.trim());
    if (out.length >= limit) break;
  }
  return out;
}

function sentences(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) =>
      s
        .replace(/^#{1,6}\s+/, "")
        .replace(/^[-*•]\s+/, "")
        .replace(/\*\*/g, "")
        .trim()
    )
    .filter((s) => s.length >= 20 && s.split(/\s+/).length >= 5);
}

function snippetAround(text: string, index: number, radius = 110): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + radius);
  let snip = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (start > 0) snip = `…${snip}`;
  if (end < text.length) snip = `${snip}…`;
  return snip;
}

function hasNumber(value: string): boolean {
  return /(?:\$\s*)?\d[\d,]*(?:\.\d+)?(?:\s*%|\s*x\b)?/i.test(value);
}

function collectMatchingSentences(text: string, pattern: RegExp, limit = 4): string[] {
  const hits: string[] = [];
  for (const sentence of sentences(text)) {
    if (pattern.test(sentence)) hits.push(sentence.slice(0, 240));
    if (hits.length >= limit) break;
  }
  return unique(hits, limit);
}

function extractNamedCampaigns(text: string): string[] {
  const names: string[] = [];
  const bold = text.matchAll(/\*\*([^*]{4,80})\*\*/g);
  for (const match of bold) {
    const value = match[1].replace(/—.*$/, "").replace(/:.*/, "").trim();
    if (
      /prospect|retarget|launch|search|brand|promo|loyalty|video|conquest|awareness|lookalike/i.test(
        value
      )
    ) {
      names.push(value);
    }
  }
  // Title-case names after "campaign/initiative" — do not use the `i` flag on
  // [A-Z] (in JS it would also match lowercase and scoop up "campaign notes").
  const labeled = text.matchAll(
    /(?:[Cc]ampaign|[Aa]d sets?|[Ii]nitiative)\s+["“']([A-Z][A-Za-z0-9 &/+-]{3,60})/g
  );
  for (const match of labeled) {
    names.push(match[1].trim());
  }
  return unique(
    names.filter((name) => !/^(csv|notes|metrics|export)\b/i.test(name)),
    8
  );
}

export function extractDocumentIntelligence(document: DocumentContent): DocumentExtract {
  const text = analysisText(document);
  const lower = text.toLowerCase();

  const goals = collectMatchingSentences(
    text,
    /\b(goal|objective|aim|north star|success looks like|we need to)\b/i
  );

  const kpis: DocumentKpiMention[] = [];
  for (const { name, pattern } of KPI_PATTERNS) {
    const match = pattern.exec(text);
    if (!match || match.index == null) continue;
    const snippet = snippetAround(text, match.index);
    kpis.push({
      name,
      snippet,
      hasNumber: hasNumber(snippet),
    });
  }

  const audiences = unique(
    AUDIENCE_WORDS.filter((word) => lower.includes(word)).map((word) =>
      word.replace(/\b\w/g, (c) => c.toUpperCase())
    )
  );

  const channels = unique(
    CHANNEL_WORDS.filter((word) => lower.includes(word)).map((word) =>
      word.replace(/\b\w/g, (c) => c.toUpperCase())
    )
  );

  const constraints = collectMatchingSentences(
    text,
    /\b(constraint|budget|daily cap|learning phase|fatigue|cannot|don't|do not|limit|cap)\b/i
  );

  const claims = sentences(text)
    .filter((s) =>
      /\b(cpa|ctr|roas|cpc|budget|spend|efficient|fatigue|elevated|resilient|drift)/i.test(
        s
      )
    )
    .filter((s) => !/^(context|budget posture|kpi|campaign notes|recommendations|next actions)\b/i.test(s))
    .slice(0, 8)
    .map((claim) => ({
      claim: claim.slice(0, 220),
      hasEvidence: hasNumber(claim),
    }));

  const inDocRecommendations = collectMatchingSentences(
    text,
    /\b(recommend|shift|refresh|pause|protect|export|flag|pair|reallocate|test)\b/i,
    5
  );

  return {
    goals,
    kpis,
    audiences,
    channels,
    constraints,
    namedCampaigns: extractNamedCampaigns(text),
    claims,
    inDocRecommendations,
  };
}

export function suggestedDocumentFollowUps(extract: DocumentExtract): string[] {
  const options = [
    extract.namedCampaigns[0]
      ? `What does the brief say we should do with ${extract.namedCampaigns[0]}?`
      : "Which initiatives or campaigns does this brief name?",
    "Which claims have numbers behind them versus qualitative opinion?",
    extract.kpis[0]
      ? `What does the document actually say about ${extract.kpis[0].name}?`
      : "Which KPIs are mentioned, and are any targets specified?",
    "What constraints or risks should a buyer respect before reallocating?",
    "How does this brief compare to the campaign CSV from this session?",
  ];
  return options.slice(0, 3);
}
