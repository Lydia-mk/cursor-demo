import { compareBriefToCampaigns, buildIntelligence, suggestedCsvFollowUps } from "./intelligence";
import { extractDocumentIntelligence } from "./document-extract";
import { formatCurrency, formatNumber, formatPercent, formatRatio } from "./metrics";
import type {
  AnalysisSummary,
  BriefComparison,
  CampaignIntelligence,
  ChatAnswer,
  DocumentContent,
  ReportMetrics,
  ReportTotals,
  RevenueCoverage,
} from "./types";

function revenueCoverage(totals: ReportTotals): RevenueCoverage {
  if (totals.revenueCoverage) return totals.revenueCoverage;
  if (totals.roas !== null) return "complete";
  if (totals.revenue != null) return "partial";
  return "none";
}

function revenueKeyMetric(totals: ReportTotals, intel: CampaignIntelligence): string {
  const coverage = revenueCoverage(totals);
  if (coverage === "complete" && totals.roas !== null) {
    if (intel.leadGenCampaigns.length && intel.purchaseOnlyRoas !== null) {
      return `Blended ROAS ${formatRatio(totals.roas)} · purchase-only ${formatRatio(intel.purchaseOnlyRoas)} (excludes $0-value converters)`;
    }
    return `Blended ROAS ${formatRatio(totals.roas)} on ${formatCurrency(totals.revenue)} revenue`;
  }
  if (coverage === "partial") {
    return `${formatNumber(totals.conversions)} conversions · ${formatCurrency(totals.revenue)} partial revenue (blended ROAS hidden until every row has a value)`;
  }
  return `${formatNumber(totals.conversions)} conversions with no revenue column`;
}

function formatComparison(comparison: BriefComparison | null): string[] {
  if (!comparison) return [];
  const lines: string[] = [];
  comparison.aligned.forEach((item) => lines.push(`Brief vs CSV (aligned): ${item}`));
  comparison.tensions.forEach((item) => lines.push(`Brief vs CSV (tension): ${item}`));
  if (comparison.namedInBriefOnly.length) {
    lines.push(
      `Named in the brief but not in this CSV: ${comparison.namedInBriefOnly.join(", ")}.`
    );
  }
  if (comparison.topCsvUnmentioned.length) {
    lines.push(
      `Largest CSV lines not named in the brief: ${comparison.topCsvUnmentioned.join(", ")}.`
    );
  }
  return lines;
}

export function buildHeuristicSummary(
  metrics: ReportMetrics,
  companionDocument?: DocumentContent | null
): AnalysisSummary {
  const { totals, campaigns } = metrics;
  const intel = buildIntelligence(metrics);
  const comparison = companionDocument
    ? compareBriefToCampaigns(extractDocumentIntelligence(companionDocument), metrics)
    : null;

  const scale = intel.classifications.filter((c) => c.action === "scale");
  const pause = intel.classifications.filter((c) => c.action === "pause");
  const protect = intel.classifications.filter((c) => c.action === "protect");
  const test = intel.classifications.filter((c) => c.action === "test");
  const purchaseScale =
    scale.find((c) => c.objective === "purchase") ?? null;
  const purchaseProtect =
    protect.find((c) => c.objective === "purchase") ?? protect[0];
  const headlineScale = purchaseScale ?? scale[0];

  const keyMetrics = [
    `Total spend ${formatCurrency(totals.spend)} across ${totals.campaignCount} campaigns`,
    `CTR ${formatPercent(totals.ctr)} · CVR ${formatPercent(totals.cvr)} · CPC ${formatCurrency(totals.cpc)} · CPA ${formatCurrency(totals.cpa)}`,
    revenueKeyMetric(totals, intel),
  ];
  if (intel.channels[0]) {
    keyMetrics.push(
      `Largest inferred channel: ${intel.channels[0].channel} (${(intel.channels[0].spendShare * 100).toFixed(0)}% of spend, CPA ${formatCurrency(intel.channels[0].cpa)})`
    );
  }

  const trends: string[] = [intel.concentration.note];
  if (intel.channels.length >= 2) {
    const [a, b] = intel.channels;
    trends.push(
      `Channel mix: ${a.channel} ${formatCurrency(a.spend)} vs ${b.channel} ${formatCurrency(b.spend)}.`
    );
  }
  const cheap = intel.classifications.find(
    (c) => c.vsCpaPct !== null && c.vsCpaPct < -0.15 && !c.volumeLimited
  );
  if (cheap) {
    trends.push(
      `${cheap.campaign} beats blended CPA by ${Math.abs(cheap.vsCpaPct! * 100).toFixed(0)}% (${cheap.inferredChannel}).`
    );
  }
  intel.anomalies.slice(0, 2).forEach((flag) => trends.push(flag));
  formatComparison(comparison).forEach((line) => trends.push(line));

  const campaignInsights: string[] = [];
  intel.classifications
    .filter((c) => c.action !== "watch")
    .slice(0, 6)
    .forEach((c) => {
      campaignInsights.push(`[${c.action}] ${c.campaign}: ${c.reason}`);
    });
  campaigns
    .slice()
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 3)
    .forEach((c) => {
      const cls = intel.classifications.find((x) => x.campaign === c.campaign);
      campaignInsights.push(
        `${c.campaign}: spend ${formatCurrency(c.spend)} (${((cls?.spendShare ?? 0) * 100).toFixed(1)}%), CTR ${formatPercent(c.ctr)}, CVR ${formatPercent(c.cvr)}, CPA ${formatCurrency(c.cpa)}${
          c.roas !== null && !intel.leadGenCampaigns.includes(c.campaign)
            ? `, ROAS ${formatRatio(c.roas)}`
            : ""
        }.`
      );
    });

  const recommendations: string[] = [];
  intel.reallocations.forEach((move) => {
    const extra =
      move.estimatedExtraConversions !== null
        ? ` ~${move.estimatedExtraConversions.toFixed(0)} extra conversions`
        : "";
    const rev =
      move.estimatedRevenueDelta !== null
        ? ` / ${formatCurrency(move.estimatedRevenueDelta)} revenue`
        : "";
    recommendations.push(
      `Reallocate ${formatCurrency(move.amount)} from ${move.from} to ${move.to} (${`${extra}${rev}`.trim()} if current ratios hold). ${move.caveat}`
    );
  });
  test.forEach((c) => recommendations.push(`Test: ${c.campaign} — ${c.reason}`));
  if (
    purchaseProtect &&
    headlineScale &&
    purchaseProtect.campaign !== headlineScale.campaign
  ) {
    recommendations.push(
      `Hold ${purchaseProtect.campaign} steady (already a large efficient line) and add budget to ${headlineScale.campaign} first to reduce diminishing-returns risk.`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      "Keep measuring weekly; reallocate toward below-average CPA lines with enough conversion volume to trust the ratio."
    );
  }

  const nextActions = [
    headlineScale
      ? `Raise daily caps ~15% on ${headlineScale.campaign} and hold CPA within 10% of ${formatCurrency(
          campaigns.find((c) => c.campaign === headlineScale.campaign)?.cpa ?? null
        )} for three days.`
      : "Flag any campaign whose CPA rises above 1.5× account average for creative refresh.",
    pause[0]
      ? `Cap or pause ${pause[0].campaign} this week; reclaim spend for the scale list.`
      : "Set a kill rule: pause any non-awareness line at >1.5× blended CPA after three days of material spend.",
    intel.leadGenCampaigns.length
      ? `Report ${intel.leadGenCampaigns.join(", ")} on CPA / CPL, not ROAS, until conversion value is populated.`
      : "If any line is actually lead-gen, stop reading its 0x ROAS as media waste.",
    companionDocument
      ? "Use the brief comparison above in the stakeholder readout so narrative and numbers stay in sync."
      : "Pair this CSV with the campaign brief so goals and constraints sit next to the ratios.",
  ];

  const flags = [
    ...intel.quality.map((q) => q.message),
    ...intel.anomalies,
  ].slice(0, 6);

  const winner = headlineScale ?? purchaseProtect;
  const risk = pause[0];
  const executiveSummary = [
    `This report covers ${totals.campaignCount} campaigns with ${formatCurrency(totals.spend)} spend`,
    revenueCoverage(totals) === "complete" && totals.roas !== null
      ? ` generating ${formatCurrency(totals.revenue)} revenue (${formatRatio(totals.roas)} blended ROAS`
      : revenueCoverage(totals) === "partial"
        ? ` driving ${formatNumber(totals.conversions)} conversions (${formatCurrency(totals.revenue)} partial revenue`
        : ` driving ${formatNumber(totals.conversions)} conversions`,
    revenueCoverage(totals) === "complete" && intel.purchaseOnlyRoas !== null && intel.leadGenCampaigns.length
      ? `; purchase-only ${formatRatio(intel.purchaseOnlyRoas)})`
      : revenueCoverage(totals) === "complete" && totals.roas !== null
        ? ")"
        : revenueCoverage(totals) === "partial"
          ? ")"
          : "",
    ` at ${formatPercent(totals.ctr)} CTR, ${formatPercent(totals.cvr)} CVR, and ${formatCurrency(totals.cpa)} CPA.`,
    winner ? ` ${winner.campaign} is the efficiency move (${winner.action}).` : "",
    risk ? ` ${risk.campaign} is the first cut.` : "",
    intel.reallocations[0]
      ? ` A ${formatCurrency(intel.reallocations[0].amount)} shift from ${intel.reallocations[0].from} to ${intel.reallocations[0].to} is the highest-leverage budget action.`
      : "",
  ].join("");

  return {
    executiveSummary,
    keyMetrics,
    trends: trends.slice(0, 6),
    campaignInsights: campaignInsights.slice(0, 8),
    recommendations: recommendations.slice(0, 6),
    nextActions: nextActions.slice(0, 4),
    flags,
    followUps: suggestedCsvFollowUps(intel),
    source: "heuristic",
  };
}

export function answerHeuristicChat(
  question: string,
  metrics: ReportMetrics,
  companionDocument?: DocumentContent | null
): ChatAnswer {
  const q = question.toLowerCase();
  const { totals, campaigns } = metrics;
  const intel = buildIntelligence(metrics);
  const followUps = suggestedCsvFollowUps(intel, question);
  const comparison = companionDocument
    ? compareBriefToCampaigns(extractDocumentIntelligence(companionDocument), metrics)
    : null;

  const bySpend = [...campaigns].sort((a, b) => b.spend - a.spend);
  const leadSet = new Set(intel.leadGenCampaigns);
  const byCpa = [...campaigns]
    .filter((c) => c.cpa !== null && c.conversions >= 15)
    .sort((a, b) => (a.cpa ?? 0) - (b.cpa ?? 0));
  const byRoas = [...campaigns]
    .filter((c) => c.roas !== null && !leadSet.has(c.campaign) && (c.revenue ?? 0) > 0)
    .sort((a, b) => (b.roas ?? 0) - (a.roas ?? 0));

  if (
    /\b(brief|document|narrative|compare|aligned|tension)\b/.test(q) &&
    comparison
  ) {
    const lines = formatComparison(comparison);
    return {
      answer:
        lines.length > 0
          ? `Brief vs this CSV:\n${lines.map((l) => `• ${l}`).join("\n")}`
          : "A companion brief is in this session, but I don’t see a strong named overlap with these campaign rows. Ask about a specific channel (prospecting, retargeting, brand search).",
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(reallocate|reallocat|shift budget|move spend|budget move)\b/.test(q)) {
    if (intel.reallocations.length === 0) {
      return {
        answer:
          "No high-confidence reallocation stands out. That usually means either spend is already on the efficient lines, or conversion volume is too thin to trust CPA.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = intel.reallocations.map((m) => {
      const extra =
        m.estimatedExtraConversions !== null
          ? `; ~${m.estimatedExtraConversions.toFixed(0)} extra conv`
          : "";
      const rev =
        m.estimatedRevenueDelta !== null ? `; ${formatCurrency(m.estimatedRevenueDelta)} revenue` : "";
      return `• ${formatCurrency(m.amount)} from ${m.from} → ${m.to}${extra}${rev}\n  ${m.caveat}`;
    });
    return {
      answer: `Suggested budget moves (directional):\n${lines.join("\n")}`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(waste|wasting|cut|pause|inefficient|kill)\b/.test(q)) {
    const pause = intel.classifications.filter((c) => c.action === "pause");
    if (pause.length === 0) {
      return {
        answer:
          "No clear pause list versus account averages after excluding upper-funnel and $0-value lead lines. Watch CPA drift weekly.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = pause.map((c) => `• ${c.campaign} — ${c.reason}`);
    return {
      answer: `Pause / cap first:\n${lines.join("\n")}\n\nRedeploy toward the scale list rather than spreading evenly.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(increase|scale|spend more|invest|protect)\b/.test(q)) {
    const winners = intel.classifications.filter(
      (c) => c.action === "scale" || c.action === "protect"
    );
    if (winners.length === 0) {
      return {
        answer:
          "Not enough conversion volume to recommend scaling confidently. Add conversions (and revenue if this is a purchase account) then re-ask.",
        followUps,
        source: "heuristic",
      };
    }
    const lines = winners.map((c) => `• [${c.action}] ${c.campaign} — ${c.reason}`);
    return {
      answer: `Scale / protect:\n${lines.join(
        "\n"
      )}\n\nRaise caps ~15% on scale lines and hold CPA within 10% of current. Do not pile onto a line that already has >30% of spend.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(cvr|conversion rate|funnel|landing)\b/.test(q)) {
    const ranked = [...campaigns]
      .filter((c) => c.cvr !== null && c.clicks >= 80)
      .sort((a, b) => (b.cvr ?? 0) - (a.cvr ?? 0));
    const best = ranked[0];
    const worst = ranked[ranked.length - 1];
    const tests = intel.classifications.filter((c) => c.action === "test");
    return {
      answer: [
        `Account CVR is ${formatPercent(totals.cvr)} (${formatNumber(totals.conversions)} conv / ${formatNumber(totals.clicks)} clicks).`,
        best ? ` Best CVR: ${best.campaign} at ${formatPercent(best.cvr)}.` : "",
        worst && worst !== best ? ` Weakest: ${worst.campaign} at ${formatPercent(worst.cvr)}.` : "",
        tests[0] ? ` Funnel test: ${tests[0].reason}` : "",
      ]
        .join("")
        .trim(),
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(lead[- ]?gen|app install|zero revenue|0x|ignore roas)\b/.test(q)) {
    if (intel.leadGenCampaigns.length === 0) {
      return {
        answer:
          "No converting campaigns have $0 conversion value in this file. ROAS is a fair lens where revenue is populated.",
        followUps,
        source: "heuristic",
      };
    }
    return {
      answer: `${intel.leadGenCampaigns.join(", ")} have conversions with $0 conversion value. That is a lead/app/unmapped-value pattern — rank them on CPA, not ROAS. Purchase-only ROAS is ${formatRatio(intel.purchaseOnlyRoas)} vs blended ${formatRatio(totals.roas)}.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(channel|search|prospect|retarget|awareness|mix)\b/.test(q)) {
    const lines = intel.channels.map(
      (ch) =>
        `• ${ch.channel}: ${formatCurrency(ch.spend)} (${(ch.spendShare * 100).toFixed(0)}%), CPA ${formatCurrency(ch.cpa)}, CTR ${formatPercent(ch.ctr)}${
          ch.roas !== null ? `, ROAS ${formatRatio(ch.roas)}` : ""
        }`
    );
    return {
      answer: `Inferred from campaign names (not a platform breakdown):\n${lines.join("\n")}\n\nDon’t compare awareness CPA to retargeting CPA as if they had the same job.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(anomal|outlier|data quality|warning|unreliable|volume)\b/.test(q)) {
    const lines = [
      ...intel.quality.map((i) => `• ${i.message}`),
      ...intel.anomalies.map((a) => `• ${a}`),
    ];
    return {
      answer:
        lines.length > 0
          ? `Quality / anomaly flags:\n${lines.join("\n")}`
          : "No integrity issues jumped out. CPA on thin-volume lines is still directional.",
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(ceo|executive|summary|board|overview)\b/.test(q)) {
    const best = byCpa[0];
    const worst = intel.classifications.find((c) => c.action === "pause");
    const move = intel.reallocations[0];
    return {
      answer: [
        `Executive snapshot: ${formatCurrency(totals.spend)} spend → ${formatNumber(totals.conversions)} conversions`,
        totals.roas !== null
          ? ` at ${formatRatio(totals.roas)} blended ROAS (${formatCurrency(totals.revenue)}).`
          : revenueCoverage(totals) === "partial"
            ? ` at ${formatCurrency(totals.cpa)} blended CPA, incomplete revenue (${formatCurrency(totals.revenue)}).`
            : ` at ${formatCurrency(totals.cpa)} blended CPA.`,
        intel.leadGenCampaigns.length
          ? ` Purchase-only ROAS ${formatRatio(intel.purchaseOnlyRoas)} after excluding $0-value converters.`
          : "",
        best ? ` Efficiency leader: ${best.campaign} (${formatCurrency(best.cpa)} CPA).` : "",
        worst ? ` Watch list: ${worst.campaign}.` : "",
        move
          ? ` Ask-for-the-meeting: move ${formatCurrency(move.amount)} from ${move.from} to ${move.to}.`
          : "",
      ]
        .join("")
        .trim(),
      followUps,
      source: "heuristic",
    };
  }

  if (/\bctr|click[- ]?through\b/.test(q)) {
    const best = [...campaigns].sort((a, b) => (b.ctr ?? -1) - (a.ctr ?? -1))[0];
    return {
      answer: best
        ? `Account CTR is ${formatPercent(totals.ctr)}. Best CTR: ${best.campaign} at ${formatPercent(best.ctr)} on ${formatNumber(best.impressions)} impressions.`
        : `Account CTR is ${formatPercent(totals.ctr)}.`,
      followUps,
      source: "heuristic",
    };
  }

  if (/\broas|revenue\b/.test(q)) {
    const coverage = revenueCoverage(totals);
    if (coverage === "none" || totals.roas === null) {
      if (coverage === "partial") {
        return {
          answer: `Revenue is present on some rows (${formatCurrency(totals.revenue)} partial) but not all, so blended ROAS is hidden. I will not invent an account ROAS. Per-campaign ROAS still shows where revenue exists.`,
          followUps,
          source: "heuristic",
        };
      }
      return {
        answer:
          "This report has no revenue column, so ROAS cannot be calculated. I won’t guess it. Re-upload with Revenue / Conv. Value for ROAS answers.",
        followUps,
        source: "heuristic",
      };
    }
    const best = byRoas[0];
    return {
      answer: [
        `Blended ROAS is ${formatRatio(totals.roas)} on ${formatCurrency(totals.revenue)}.`,
        intel.leadGenCampaigns.length
          ? ` Purchase-only ROAS ${formatRatio(intel.purchaseOnlyRoas)} after excluding ${intel.leadGenCampaigns.join(", ")} (conversions with $0 value).`
          : "",
        best ? ` Top purchase ROAS: ${best.campaign} at ${formatRatio(best.roas)}.` : "",
      ]
        .join("")
        .trim(),
      followUps,
      source: "heuristic",
    };
  }

  if (/\b(top|best|perform)\b/.test(q)) {
    const lines = bySpend.slice(0, 5).map((c) => {
      const cls = intel.classifications.find((x) => x.campaign === c.campaign);
      return `• ${c.campaign} [${cls?.action ?? "watch"}]: ${formatCurrency(c.spend)} spend, CTR ${formatPercent(c.ctr)}, CVR ${formatPercent(c.cvr)}, CPA ${formatCurrency(c.cpa)}${
        c.roas !== null && !leadSet.has(c.campaign) ? `, ROAS ${formatRatio(c.roas)}` : ""
      }`;
    });
    return {
      answer: `Largest campaigns (action in brackets):\n${lines.join("\n")}`,
      followUps,
      source: "heuristic",
    };
  }

  const top = bySpend[0];
  return {
    answer: [
      `Using your uploaded numbers: ${totals.campaignCount} campaigns, ${formatCurrency(totals.spend)} spend, ${formatNumber(totals.clicks)} clicks, ${formatNumber(totals.conversions)} conversions, CVR ${formatPercent(totals.cvr)}`,
      totals.roas !== null ? `, ${formatRatio(totals.roas)} blended ROAS.` : ".",
      top ? ` Largest line is ${top.campaign} (${formatCurrency(top.spend)}).` : "",
      intel.reallocations[0]
        ? ` Highest-leverage move: ${formatCurrency(intel.reallocations[0].amount)} from ${intel.reallocations[0].from} to ${intel.reallocations[0].to}.`
        : " Ask about wasted budget, reallocations, funnel (CTR vs CVR), or a CEO summary.",
    ]
      .join("")
      .trim(),
    followUps,
    source: "heuristic",
  };
}
