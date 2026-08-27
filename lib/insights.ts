import type {
  AnalysisSummary,
  ReportMetrics,
  ReportTotals,
  RevenueCoverage,
} from "./types";
import { formatCurrency, formatPercent, formatRatio } from "./metrics";

function revenueCoverage(totals: ReportTotals): RevenueCoverage {
  if (totals.revenueCoverage) return totals.revenueCoverage;
  if (totals.roas !== null) return "complete";
  if (totals.revenue != null) return "partial";
  return "none";
}

function revenueKeyMetric(totals: ReportTotals): string {
  const coverage = revenueCoverage(totals);
  if (coverage === "complete" && totals.roas !== null) {
    return `Blended ROAS ${formatRatio(totals.roas)} on ${formatCurrency(totals.revenue)} revenue`;
  }
  if (coverage === "partial") {
    return `${formatNumberSafe(totals.conversions)} conversions · ${formatCurrency(totals.revenue)} partial revenue (blended ROAS hidden until every row has a value)`;
  }
  return `${formatNumberSafe(totals.conversions)} conversions with no revenue column`;
}

function rankBy<T>(
  items: T[],
  getter: (item: T) => number | null,
  direction: "asc" | "desc" = "desc"
): T[] {
  return [...items].sort((a, b) => {
    const av = getter(a);
    const bv = getter(b);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return direction === "desc" ? bv - av : av - bv;
  });
}

export function buildHeuristicSummary(metrics: ReportMetrics): AnalysisSummary {
  const { totals, campaigns } = metrics;
  const bySpend = rankBy(campaigns, (c) => c.spend, "desc");
  const byCpa = rankBy(
    campaigns.filter((c) => c.cpa !== null && c.conversions > 0),
    (c) => c.cpa,
    "asc"
  );
  const byCtr = rankBy(
    campaigns.filter((c) => c.ctr !== null),
    (c) => c.ctr,
    "desc"
  );
  const byRoas = rankBy(
    campaigns.filter((c) => c.roas !== null),
    (c) => c.roas,
    "desc"
  );

  const topSpend = bySpend[0];
  const bestCpa = byCpa[0];
  const worstCpa = byCpa[byCpa.length - 1];
  const bestCtr = byCtr[0];
  const bestRoas = byRoas[0];
  const weakRoas = byRoas.length
    ? [...byRoas].reverse().find((c) => (c.roas ?? 0) < 1.5)
    : undefined;

  const highSpendLowConv = campaigns
    .filter((c) => c.spend > totals.spend / Math.max(totals.campaignCount, 1))
    .filter((c) => c.conversions === 0 || (c.cpa !== null && totals.cpa !== null && c.cpa > totals.cpa * 1.5))
    .sort((a, b) => b.spend - a.spend);

  const keyMetrics = [
    `Total spend ${formatCurrency(totals.spend)} across ${totals.campaignCount} campaigns`,
    `CTR ${formatPercent(totals.ctr)} · CPC ${formatCurrency(totals.cpc)} · CPA ${formatCurrency(totals.cpa)}`,
    revenueKeyMetric(totals),
  ];

  const trends: string[] = [];
  if (topSpend) {
    trends.push(
      `${topSpend.campaign} is the largest spend line at ${formatCurrency(topSpend.spend)} (${pct(topSpend.spend, totals.spend)} of total).`
    );
  }
  if (bestCtr && bestCtr.ctr !== null) {
    trends.push(
      `${bestCtr.campaign} leads engagement with a ${formatPercent(bestCtr.ctr)} CTR.`
    );
  }
  if (bestRoas && bestRoas.roas !== null) {
    trends.push(
      `${bestRoas.campaign} delivers the strongest efficiency at ${formatRatio(bestRoas.roas)} ROAS.`
    );
  }
  if (highSpendLowConv[0]) {
    trends.push(
      `${highSpendLowConv[0].campaign} looks inefficient relative to account averages — high spend, weak conversion economics.`
    );
  }
  if (trends.length === 0) {
    trends.push("Campaign volume is limited; patterns will firm up with more rows.");
  }

  const campaignInsights: string[] = [];
  if (bestCpa) {
    campaignInsights.push(
      `Best CPA: ${bestCpa.campaign} at ${formatCurrency(bestCpa.cpa)} (${bestCpa.conversions} conversions).`
    );
  }
  if (worstCpa && worstCpa !== bestCpa) {
    campaignInsights.push(
      `Highest CPA: ${worstCpa.campaign} at ${formatCurrency(worstCpa.cpa)} — review creative, audience, or landing experience.`
    );
  }
  if (weakRoas && weakRoas.roas !== null) {
    campaignInsights.push(
      `${weakRoas.campaign} is below a 1.5x ROAS bar (${formatRatio(weakRoas.roas)}) and is a cut/test candidate.`
    );
  }
  bySpend.slice(0, 3).forEach((c) => {
    campaignInsights.push(
      `${c.campaign}: spend ${formatCurrency(c.spend)}, CTR ${formatPercent(c.ctr)}, CPA ${formatCurrency(c.cpa)}${
        c.roas !== null ? `, ROAS ${formatRatio(c.roas)}` : ""
      }.`
    );
  });

  const recommendations: string[] = [];
  if (bestCpa && topSpend && bestCpa.campaign !== topSpend.campaign) {
    recommendations.push(
      `Shift budget from lower-efficiency lines toward ${bestCpa.campaign}, which currently converts cheapest.`
    );
  }
  if (highSpendLowConv[0]) {
    recommendations.push(
      `Pause or tightly cap ${highSpendLowConv[0].campaign} until CPA improves; reclaim spend for proven winners.`
    );
  }
  if (bestCtr && totals.ctr !== null && bestCtr.ctr !== null && bestCtr.ctr > totals.ctr * 1.25) {
    recommendations.push(
      `Mine messaging/creative from ${bestCtr.campaign} (above-average CTR) and apply to prospecting campaigns.`
    );
  }
  if (totals.roas !== null && totals.roas < 2) {
    recommendations.push(
      "Blended ROAS is under 2x — prioritize conversion-rate lifts and prune awareness spend that cannot show downstream value."
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      "Keep measuring weekly; reallocate toward campaigns with below-average CPA and above-average CTR."
    );
  }

  const nextActions = [
    "Export the top 3 CPA campaigns and raise daily caps by 15–20%.",
    highSpendLowConv[0]
      ? `Set a kill threshold for ${highSpendLowConv[0].campaign} if CPA stays >1.5× account average for 3 days.`
      : "Flag any campaign whose CPA rises above 1.5× account average for creative refresh.",
    "Brief stakeholders with spend, CPA, and ROAS movement versus last period.",
  ];

  const executiveSummary = [
    `This report covers ${totals.campaignCount} campaigns with ${formatCurrency(totals.spend)} total spend`,
    revenueCoverage(totals) === "complete" && totals.roas !== null
      ? ` generating ${formatCurrency(totals.revenue)} revenue (${formatRatio(totals.roas)} ROAS)`
      : revenueCoverage(totals) === "partial"
        ? ` driving ${formatNumberSafe(totals.conversions)} conversions (${formatCurrency(totals.revenue)} partial revenue)`
        : ` driving ${formatNumberSafe(totals.conversions)} conversions`,
    ` at a ${formatPercent(totals.ctr)} CTR and ${formatCurrency(totals.cpa)} CPA.`,
    bestCpa
      ? ` ${bestCpa.campaign} is the efficiency leader; ${
          highSpendLowConv[0]?.campaign ?? "underperforming lines"
        } warrant immediate scrutiny.`
      : " Focus next on filling conversion and revenue fields for sharper recommendations.",
  ].join("");

  return {
    executiveSummary,
    keyMetrics,
    trends,
    campaignInsights: campaignInsights.slice(0, 6),
    recommendations: recommendations.slice(0, 5),
    nextActions: nextActions.slice(0, 4),
    source: "heuristic",
  };
}

export function answerHeuristicChat(
  question: string,
  metrics: ReportMetrics
): string {
  const q = question.toLowerCase();
  const { totals, campaigns } = metrics;
  const bySpend = rankBy(campaigns, (c) => c.spend, "desc");
  const byCpa = rankBy(
    campaigns.filter((c) => c.cpa !== null && c.conversions > 0),
    (c) => c.cpa,
    "asc"
  );
  const byRoas = rankBy(
    campaigns.filter((c) => c.roas !== null),
    (c) => c.roas,
    "desc"
  );
  const waste = campaigns
    .filter((c) => c.spend > 0)
    .filter((c) => {
      if (c.conversions === 0 && c.spend > totals.spend * 0.08) return true;
      if (c.cpa !== null && totals.cpa !== null && c.cpa > totals.cpa * 1.5) return true;
      if (c.roas !== null && c.roas < 1) return true;
      return false;
    })
    .sort((a, b) => b.spend - a.spend);

  if (
    q.includes("waste") ||
    q.includes("wasting") ||
    q.includes("cut") ||
    q.includes("pause") ||
    q.includes("inefficient")
  ) {
    if (waste.length === 0) {
      return "No clear budget waste stands out versus account averages. Watch CPA drift weekly and keep pruning if any line exceeds 1.5× blended CPA.";
    }
    const lines = waste.slice(0, 3).map((c) => {
      const reasons: string[] = [];
      if (c.conversions === 0) reasons.push("zero conversions");
      if (c.cpa !== null && totals.cpa !== null && c.cpa > totals.cpa * 1.5) {
        reasons.push(`CPA ${formatCurrency(c.cpa)} vs account ${formatCurrency(totals.cpa)}`);
      }
      if (c.roas !== null && c.roas < 1) reasons.push(`ROAS ${formatRatio(c.roas)}`);
      return `• ${c.campaign} — ${formatCurrency(c.spend)} spend (${reasons.join("; ")})`;
    });
    return `Likely wasted or inefficient spend:\n${lines.join("\n")}\n\nRecommendation: pause or cap these first, then redeploy budget to your best CPA/ROAS campaigns.`;
  }

  if (
    q.includes("increase") ||
    q.includes("scale") ||
    q.includes("budget") ||
    q.includes("spend more") ||
    q.includes("invest")
  ) {
    const winners = byCpa.slice(0, 3);
    if (winners.length === 0) {
      return "Not enough conversion data to recommend budget increases confidently. Add conversions (and revenue if possible) then re-ask.";
    }
    const lines = winners.map(
      (c) =>
        `• ${c.campaign} — CPA ${formatCurrency(c.cpa)}${
          c.roas !== null ? `, ROAS ${formatRatio(c.roas)}` : ""
        }, current spend ${formatCurrency(c.spend)}`
    );
    return `Increase spend on efficiency leaders:\n${lines.join(
      "\n"
    )}\n\nSuggested move: raise daily caps 15–20% on these while holding CPA within 10% of current.`;
  }

  if (
    q.includes("ceo") ||
    q.includes("executive") ||
    q.includes("summary") ||
    q.includes("board") ||
    q.includes("overview")
  ) {
    const best = byCpa[0];
    const worst = waste[0] ?? byCpa[byCpa.length - 1];
    return [
      `Executive snapshot: ${formatCurrency(totals.spend)} spend → ${formatNumberSafe(totals.conversions)} conversions`,
      totals.roas !== null
        ? `at ${formatRatio(totals.roas)} ROAS (${formatCurrency(totals.revenue)} revenue).`
        : revenueCoverage(totals) === "partial"
          ? `at ${formatCurrency(totals.cpa)} blended CPA, with incomplete revenue (${formatCurrency(totals.revenue)}).`
          : `at ${formatCurrency(totals.cpa)} blended CPA.`,
      best
        ? ` Efficiency leader: ${best.campaign} (${formatCurrency(best.cpa)} CPA).`
        : "",
      worst
        ? ` Watch list: ${worst.campaign} (${formatCurrency(worst.spend)} spend).`
        : "",
      " Ask for a deeper dive on any single campaign.",
    ]
      .join("")
      .trim();
  }

  if (q.includes("ctr") || q.includes("click")) {
    const best = rankBy(campaigns, (c) => c.ctr, "desc")[0];
    return best
      ? `Account CTR is ${formatPercent(totals.ctr)}. Best CTR: ${best.campaign} at ${formatPercent(best.ctr)} on ${formatNumberSafe(best.impressions)} impressions.`
      : `Account CTR is ${formatPercent(totals.ctr)}.`;
  }

  if (q.includes("roas") || q.includes("revenue")) {
    const coverage = revenueCoverage(totals);
    if (coverage === "none" || totals.roas === null) {
      if (coverage === "partial") {
        return `Revenue is present on some rows (${formatCurrency(totals.revenue)} partial) but not all, so blended ROAS is hidden. Per-campaign ROAS still shows where revenue exists. Fill empty revenue cells and re-upload for an account ROAS.`;
      }
      return "This report has no revenue column, so ROAS cannot be calculated. Re-upload with a Revenue / Conv. Value field for ROAS answers.";
    }
    const best = byRoas[0];
    return `Blended ROAS is ${formatRatio(totals.roas)} on ${formatCurrency(totals.revenue)} revenue. Top ROAS campaign: ${best?.campaign ?? "n/a"} at ${formatRatio(best?.roas ?? null)}.`;
  }

  if (q.includes("top") || q.includes("best") || q.includes("perform")) {
    const lines = bySpend.slice(0, 5).map(
      (c) =>
        `• ${c.campaign}: ${formatCurrency(c.spend)} spend, CTR ${formatPercent(c.ctr)}, CPA ${formatCurrency(c.cpa)}${
          c.roas !== null ? `, ROAS ${formatRatio(c.roas)}` : ""
        }`
    );
    return `Top campaigns by spend:\n${lines.join("\n")}`;
  }

  // Generic grounded answer
  const top = bySpend[0];
  return [
    `Using your uploaded numbers: ${totals.campaignCount} campaigns, ${formatCurrency(totals.spend)} spend, ${formatNumberSafe(totals.clicks)} clicks, ${formatNumberSafe(totals.conversions)} conversions`,
    totals.roas !== null ? `, ${formatRatio(totals.roas)} ROAS.` : ".",
    top
      ? ` Largest line is ${top.campaign} (${formatCurrency(top.spend)}).`
      : "",
    " Try asking about wasted budget, where to increase spend, or a CEO summary for a sharper answer.",
  ]
    .join("")
    .trim();
}

function pct(part: number, whole: number): string {
  if (!whole) return "0%";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function formatNumberSafe(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}
