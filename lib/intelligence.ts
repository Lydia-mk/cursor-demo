import { formatCurrency, formatPercent, formatRatio } from "./metrics";
import type {
  BriefComparison,
  CampaignClassification,
  CampaignIntelligence,
  CampaignMetrics,
  CampaignObjective,
  ChannelRollup,
  DataQualityIssue,
  DocumentExtract,
  InsightCard,
  ReallocationMove,
  RecommendedAction,
  ReportMetrics,
} from "./types";

const MIN_CONVERSIONS_FOR_CPA = 15;
const MIN_CLICKS_FOR_RATES = 80;
const MIN_IMPRESSIONS_FOR_CTR = 1_000;
const MATERIAL_SPEND_SHARE = 0.05;
const LINEAR_WHAT_IF =
  "Linear what-if at current CPA/ROAS — not a forecast. Scale in steps and watch CPA.";

const CHANNEL_RULES: { pattern: RegExp; channel: string }[] = [
  { pattern: /brand.{0,24}search|search.{0,24}brand/i, channel: "Brand search" },
  { pattern: /retarget|remarket|cart abandon|abandoned cart/i, channel: "Retargeting" },
  { pattern: /prospect|lookalike|cold audience|top of funnel|\btof\b/i, channel: "Prospecting" },
  { pattern: /competitor|conquest/i, channel: "Conquest" },
  { pattern: /lead[- ]?gen|email capture|lead form/i, channel: "Lead gen" },
  { pattern: /app install|\buai\b|\bcpi\b/i, channel: "App" },
  { pattern: /display|banner|programmatic|remnant/i, channel: "Display" },
  { pattern: /video|awareness|reach|vtr|thru[- ]?play/i, channel: "Awareness" },
  { pattern: /loyalty|upsell|retention|\bcrm\b/i, channel: "Retention" },
  { pattern: /holiday|promo|flash sale|sale event/i, channel: "Promo" },
  { pattern: /\bsearch\b|\bsem\b|\bsea\b/i, channel: "Search" },
  { pattern: /social|meta|facebook|instagram|tiktok|linkedin/i, channel: "Social" },
];

export function inferChannel(name: string): string {
  for (const rule of CHANNEL_RULES) {
    if (rule.pattern.test(name)) return rule.channel;
  }
  return "Unclassified";
}

export function inferObjective(
  row: CampaignMetrics,
  channel: string
): CampaignObjective {
  if (channel === "Awareness" || channel === "Display") return "awareness";
  if (channel === "App") return "app";
  if (channel === "Lead gen") return "lead";
  if (row.conversions > 0 && row.revenue === 0) return "lead";
  if (row.revenue !== null && row.revenue > 0) return "purchase";
  if (channel === "Brand search" || channel === "Retargeting" || channel === "Promo") {
    return "purchase";
  }
  return "unknown";
}

function pctDelta(value: number | null, baseline: number | null): number | null {
  if (value === null || baseline === null || baseline === 0) return null;
  return (value - baseline) / baseline;
}

function spendShare(spend: number, total: number): number {
  if (!total) return 0;
  return spend / total;
}

function isLeadStyle(row: CampaignMetrics): boolean {
  return row.conversions > 0 && row.revenue === 0;
}

function volumeLimited(row: CampaignMetrics): boolean {
  const cpaUnreliable =
    row.conversions > 0 && row.conversions < MIN_CONVERSIONS_FOR_CPA;
  const rateUnreliable =
    row.clicks > 0 && row.clicks < MIN_CLICKS_FOR_RATES;
  return cpaUnreliable || rateUnreliable;
}

function formatSignedPct(delta: number | null): string {
  if (delta === null) return "n/a";
  const pct = delta * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(0)}%`;
}

export function collectIntegrityWarnings(campaigns: CampaignMetrics[]): string[] {
  const warnings: string[] = [];
  for (const row of campaigns) {
    if (row.impressions > 0 && row.clicks > row.impressions) {
      warnings.push(
        `${row.campaign}: clicks exceed impressions — CTR is not interpretable until the export is cleaned.`
      );
    }
    if (row.clicks > 0 && row.conversions > row.clicks) {
      warnings.push(
        `${row.campaign}: conversions exceed clicks — check attribution windows or result mapping.`
      );
    }
    if (row.spend > 0 && row.impressions === 0 && row.clicks === 0) {
      warnings.push(
        `${row.campaign}: spend with zero impressions and clicks — delivery or export gap.`
      );
    }
  }
  return warnings;
}

function qualityIssues(metrics: ReportMetrics): DataQualityIssue[] {
  const { totals, campaigns } = metrics;
  const issues: DataQualityIssue[] = [];

  for (const message of collectIntegrityWarnings(campaigns)) {
    const campaign = message.split(":")[0];
    issues.push({
      code: "integrity",
      severity: "critical",
      message,
      campaign,
    });
  }

  const leadGen = campaigns.filter(isLeadStyle).map((c) => c.campaign);
  if (leadGen.length) {
    issues.push({
      code: "zero_value_converters",
      severity: "warning",
      message: `${leadGen.length} campaign${leadGen.length === 1 ? "" : "s"} (${leadGen.join(", ")}) have conversions but $0 conversion value. Judge them on CPA, not ROAS — a 0x ROAS here is a tracking/objective issue, not wasted media.`,
    });
  }

  if (totals.revenueCoverage === "partial") {
    issues.push({
      code: "partial_revenue",
      severity: "warning",
      message:
        "Revenue is missing on some rows, so blended ROAS is hidden. Per-campaign ROAS still shows where a value exists.",
    });
  } else if (totals.revenueCoverage === "none") {
    issues.push({
      code: "no_revenue",
      severity: "neutral",
      message:
        "No revenue column — efficiency is CPA/CTR only. Re-upload with conversion value for ROAS.",
    });
  }

  const thin = campaigns.filter(
    (c) => c.spend >= totals.spend * MATERIAL_SPEND_SHARE && volumeLimited(c)
  );
  if (thin.length) {
    issues.push({
      code: "thin_volume",
      severity: "warning",
      message: `CPA/CTR on ${thin.map((c) => c.campaign).join(", ")} is directional only (low conversions or clicks). Don’t reallocate on a single noisy ratio.`,
    });
  }

  const noConv = campaigns.filter(
    (c) => c.spend >= totals.spend * MATERIAL_SPEND_SHARE && c.conversions === 0
  );
  if (noConv.length) {
    issues.push({
      code: "zero_conversion_spend",
      severity: "critical",
      message: `${noConv.map((c) => c.campaign).join(", ")} spent meaningfully with zero conversions.`,
    });
  }

  return issues;
}

function classifyCampaign(
  row: CampaignMetrics,
  totals: ReportMetrics["totals"]
): CampaignClassification {
  const channel = inferChannel(row.campaign);
  const objective = inferObjective(row, channel);
  const share = spendShare(row.spend, totals.spend);
  const vsCpa = pctDelta(row.cpa, totals.cpa);
  const vsCtr = pctDelta(row.ctr, totals.ctr);
  const vsCvr = pctDelta(row.cvr, totals.cvr);
  const vsRoas = pctDelta(row.roas, totals.roas);
  const limited = volumeLimited(row);
  const lead = isLeadStyle(row);
  const upperFunnel = objective === "awareness";

  let action: RecommendedAction = "watch";
  let reason = "No strong efficiency signal versus account averages.";

  const cheapCpa =
    row.cpa !== null && totals.cpa !== null && row.cpa <= totals.cpa * 0.85;
  const expensiveCpa =
    row.cpa !== null && totals.cpa !== null && row.cpa >= totals.cpa * 1.4;
  const strongRoas =
    !lead && row.roas !== null && totals.roas !== null && row.roas >= Math.max(totals.roas * 1.15, 2);
  const weakRoas = !lead && row.roas !== null && row.roas < 1;
  const highCtrLowCvr =
    row.ctr !== null &&
    totals.ctr !== null &&
    row.cvr !== null &&
    totals.cvr !== null &&
    row.ctr > totals.ctr * 1.2 &&
    row.cvr < totals.cvr * 0.75 &&
    row.clicks >= MIN_CLICKS_FOR_RATES;
  const lowCtrHighCvr =
    row.ctr !== null &&
    totals.ctr !== null &&
    row.cvr !== null &&
    totals.cvr !== null &&
    row.ctr < totals.ctr * 0.75 &&
    row.cvr > totals.cvr * 1.2 &&
    row.impressions >= MIN_IMPRESSIONS_FOR_CTR;

  if (row.conversions === 0 && share >= MATERIAL_SPEND_SHARE && !upperFunnel) {
    action = "pause";
    reason = `Material spend (${(share * 100).toFixed(1)}% of account) with zero conversions.`;
  } else if (upperFunnel && expensiveCpa) {
    action = "watch";
    reason = `Upper-funnel ${channel} looks expensive on CPA (${formatCurrency(row.cpa)} vs blended ${formatCurrency(totals.cpa)}). Judge on reach/CTR unless this line was meant to be direct response.`;
  } else if (weakRoas && share >= MATERIAL_SPEND_SHARE && !upperFunnel) {
    action = "pause";
    reason = `ROAS ${formatRatio(row.roas)} on ${formatCurrency(row.spend)} — below break-even if conversion value is complete.`;
  } else if (expensiveCpa && share >= MATERIAL_SPEND_SHARE && !upperFunnel && !lead) {
    action = "pause";
    reason = `CPA ${formatCurrency(row.cpa)} is ${formatSignedPct(vsCpa)} vs blended ${formatCurrency(totals.cpa)} with ${(share * 100).toFixed(1)}% of spend.`;
  } else if (lead && cheapCpa && row.conversions >= MIN_CONVERSIONS_FOR_CPA) {
    action = "scale";
    reason = `Lead/app-style efficiency: CPA ${formatCurrency(row.cpa)} (${formatSignedPct(vsCpa)} vs blended) on ${row.conversions} conversions. Ignore 0x ROAS.`;
  } else if ((cheapCpa || strongRoas) && !limited && share < 0.35) {
    action = share < 0.08 ? "scale" : "protect";
    reason = strongRoas
      ? `ROAS ${formatRatio(row.roas)} (${formatSignedPct(vsRoas)} vs blended) with room to add spend.`
      : `CPA ${formatCurrency(row.cpa)} is ${formatSignedPct(vsCpa)} vs blended — efficiency leader.`;
    if (share >= 0.2 && action === "scale") {
      action = "protect";
      reason += " Already a large share of budget — scale secondary winners first to avoid diminishing returns.";
    }
  } else if (highCtrLowCvr) {
    action = "test";
    reason = `CTR ${formatPercent(row.ctr)} beats the account, but CVR ${formatPercent(row.cvr)} lags — creative is working; test landing page, offer, or audience quality.`;
  } else if (lowCtrHighCvr) {
    action = "test";
    reason = `CVR ${formatPercent(row.cvr)} is strong while CTR ${formatPercent(row.ctr)} lags — refresh hooks/creative before pouring more spend.`;
  } else if (limited && share >= MATERIAL_SPEND_SHARE) {
    action = "watch";
    reason = `Spend is material but volume is thin (${row.conversions} conv / ${row.clicks} clicks) — ratios will swing.`;
  }

  return {
    campaign: row.campaign,
    action,
    reason,
    spendShare: share,
    vsCpaPct: vsCpa,
    vsCtrPct: vsCtr,
    vsCvrPct: vsCvr,
    vsRoasPct: vsRoas,
    volumeLimited: limited,
    inferredChannel: channel,
    objective,
  };
}

function channelRollups(metrics: ReportMetrics): ChannelRollup[] {
  const groups = new Map<string, CampaignMetrics[]>();
  for (const row of metrics.campaigns) {
    const channel = inferChannel(row.campaign);
    const list = groups.get(channel) ?? [];
    list.push(row);
    groups.set(channel, list);
  }

  const rollups: ChannelRollup[] = [];
  for (const [channel, rows] of groups) {
    const spend = rows.reduce((s, r) => s + r.spend, 0);
    const impressions = rows.reduce((s, r) => s + r.impressions, 0);
    const clicks = rows.reduce((s, r) => s + r.clicks, 0);
    const conversions = rows.reduce((s, r) => s + r.conversions, 0);
    const revenueRows = rows.filter((r) => r.revenue !== null && r.revenue > 0);
    const revenue = revenueRows.reduce((s, r) => s + (r.revenue ?? 0), 0);
    const spendForRoas = revenueRows.reduce((s, r) => s + r.spend, 0);
    rollups.push({
      channel,
      spend,
      spendShare: spendShare(spend, metrics.totals.spend),
      conversions,
      cpa: conversions ? spend / conversions : null,
      ctr: impressions ? clicks / impressions : null,
      cvr: clicks ? conversions / clicks : null,
      roas: spendForRoas ? revenue / spendForRoas : null,
      campaignCount: rows.length,
    });
  }

  return rollups.sort((a, b) => b.spend - a.spend);
}

function buildReallocations(
  metrics: ReportMetrics,
  classifications: CampaignClassification[]
): ReallocationMove[] {
  const byName = new Map(metrics.campaigns.map((c) => [c.campaign, c]));
  const classByName = new Map(classifications.map((c) => [c.campaign, c]));

  const donors = classifications
    .filter((c) => {
      if (c.action !== "pause") return false;
      if (c.objective === "awareness") return false;
      if (c.volumeLimited && (byName.get(c.campaign)?.conversions ?? 0) > 0) return false;
      return c.spendShare >= MATERIAL_SPEND_SHARE;
    })
    .sort((a, b) => b.spendShare - a.spendShare);

  const recipients = classifications
    .filter((c) => {
      if (c.action !== "scale" && c.action !== "protect") return false;
      if (c.action === "protect" && c.spendShare >= 0.2) return false;
      if (c.volumeLimited) return false;
      if (c.spendShare >= 0.32) return false;
      const row = byName.get(c.campaign);
      if (!row || row.cpa === null) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.action !== b.action) {
        if (a.action === "scale") return -1;
        if (b.action === "scale") return 1;
      }
      const ra = byName.get(a.campaign);
      const rb = byName.get(b.campaign);
      const aCpa = ra?.cpa ?? Number.POSITIVE_INFINITY;
      const bCpa = rb?.cpa ?? Number.POSITIVE_INFINITY;
      return aCpa - bCpa;
    });

  const moves: ReallocationMove[] = [];
  for (const donor of donors.slice(0, 3)) {
    const fromRow = byName.get(donor.campaign);
    if (!fromRow) continue;
    const amount = Math.min(fromRow.spend * 0.2, metrics.totals.spend * 0.12);
    if (amount < 50) continue;

    const sameJob = recipients.filter(
      (r) => r.campaign !== donor.campaign && r.objective === donor.objective
    );
    const purchaseFallback = recipients.filter(
      (r) =>
        r.campaign !== donor.campaign &&
        (r.objective === "purchase" || r.objective === donor.objective)
    );
    const targets = (sameJob.length ? sameJob : purchaseFallback).slice(0, 2);
    if (targets.length === 0) continue;

    const slice = amount / targets.length;
    for (const target of targets) {
      const toRow = byName.get(target.campaign);
      if (!toRow || toRow.cpa === null) continue;

      const lostConv =
        fromRow.cpa && fromRow.conversions > 0 ? slice / fromRow.cpa : 0;
      const gainedConv = slice / toRow.cpa;
      const extra = gainedConv - lostConv;

      let revenueDelta: number | null = null;
      if (
        toRow.roas !== null &&
        !isLeadStyle(toRow) &&
        (fromRow.roas === null || isLeadStyle(fromRow) || fromRow.roas !== null)
      ) {
        const fromRoas = isLeadStyle(fromRow) ? 0 : fromRow.roas ?? 0;
        const toRoas = toRow.roas;
        revenueDelta = slice * (toRoas - fromRoas);
      }

      const donorClass = classByName.get(donor.campaign);
      moves.push({
        from: donor.campaign,
        to: target.campaign,
        amount: Math.round(slice),
        rationale: `Move ~20% of ${donor.campaign} (${donorClass?.reason ?? "below-average efficiency"}) into ${target.campaign}.`,
        estimatedExtraConversions: Number.isFinite(extra) ? extra : null,
        estimatedRevenueDelta: revenueDelta,
        caveat: LINEAR_WHAT_IF,
      });
    }
  }

  return moves.slice(0, 4);
}

function concentration(metrics: ReportMetrics) {
  const ranked = [...metrics.campaigns].sort((a, b) => b.spend - a.spend);
  const total = metrics.totals.spend;
  const top = ranked[0];
  const topShare = top ? spendShare(top.spend, total) : 0;
  const top3Share = ranked.slice(0, 3).reduce((s, r) => s + spendShare(r.spend, total), 0);
  const herfindahl = ranked.reduce((s, r) => {
    const share = spendShare(r.spend, total);
    return s + share * share;
  }, 0);

  let note = "Spend is reasonably spread across campaigns.";
  if (topShare >= 0.4) {
    note = `${top?.campaign} holds ${(topShare * 100).toFixed(0)}% of spend — concentration risk if it fatigues.`;
  } else if (herfindahl >= 0.25) {
    note = "Budget is concentrated in a few lines; a miss on the leaders moves account CPA quickly.";
  } else if (top && topShare >= 0.2) {
    const topClassCheap =
      top.cpa !== null &&
      metrics.totals.cpa !== null &&
      top.cpa <= metrics.totals.cpa;
    note = topClassCheap
      ? `${top.campaign} is the largest line (${(topShare * 100).toFixed(0)}% of spend) and is at or better than blended CPA — protect it, scale smaller winners first.`
      : `${top.campaign} is the largest line (${(topShare * 100).toFixed(0)}% of spend) but is not the efficiency leader — that is a diminishing-returns / misallocation signal.`;
  }

  return {
    topCampaign: top?.campaign ?? null,
    topShare,
    top3Share,
    herfindahl,
    note,
  };
}

function anomalies(metrics: ReportMetrics, classifications: CampaignClassification[]): string[] {
  const flags: string[] = [];
  const { totals, campaigns } = metrics;

  for (const row of campaigns) {
    const share = spendShare(row.spend, totals.spend);
    const cls = classifications.find((c) => c.campaign === row.campaign);
    if (row.ctr !== null && totals.ctr !== null && row.impressions >= MIN_IMPRESSIONS_FOR_CTR) {
      if (row.ctr >= totals.ctr * 3) {
        flags.push(
          `${row.campaign} CTR ${formatPercent(row.ctr)} is 3×+ the account — verify click quality (bots, accidental clicks) before scaling.`
        );
      } else if (row.ctr <= totals.ctr * 0.33 && share >= MATERIAL_SPEND_SHARE) {
        flags.push(
          `${row.campaign} CTR ${formatPercent(row.ctr)} is far below account ${formatPercent(totals.ctr)} — creative or placement problem.`
        );
      }
    }
    if (
      cls?.objective !== "awareness" &&
      row.cpa !== null &&
      totals.cpa !== null &&
      row.cpa >= totals.cpa * 2.5 &&
      share >= MATERIAL_SPEND_SHARE &&
      row.conversions >= MIN_CONVERSIONS_FOR_CPA
    ) {
      flags.push(
        `${row.campaign} CPA ${formatCurrency(row.cpa)} is 2.5×+ blended ${formatCurrency(totals.cpa)} with material spend.`
      );
    }
  }

  return flags.slice(0, 5);
}

function buildCards(
  metrics: ReportMetrics,
  intel: Omit<CampaignIntelligence, "cards">
): InsightCard[] {
  const cards: InsightCard[] = [];
  const { totals } = metrics;
  const move = intel.reallocations[0];
  if (move) {
    const extra =
      move.estimatedExtraConversions !== null
        ? ` Directional impact: ~${move.estimatedExtraConversions.toFixed(0)} extra conversions` +
          (move.estimatedRevenueDelta !== null
            ? ` and ${formatCurrency(move.estimatedRevenueDelta)} revenue`
            : "") +
          " if ratios hold."
        : "";
    cards.push({
      title: "Budget move",
      body: `Shift ${formatCurrency(move.amount)} from ${move.from} → ${move.to}.${extra} ${move.caveat}`,
      tone: "positive",
    });
  }

  const scale = intel.classifications.find(
    (c) => c.action === "scale" && c.objective === "purchase"
  ) ?? intel.classifications.find((c) => c.action === "scale");
  const protect = intel.classifications.find((c) => c.action === "protect");
  const winner = scale ?? protect;
  if (winner) {
    cards.push({
      title: winner.action === "scale" ? "Scale" : "Protect",
      body: `${winner.campaign}: ${winner.reason}`,
      tone: "positive",
    });
  }

  const pause = intel.classifications.find((c) => c.action === "pause");
  if (pause) {
    cards.push({
      title: "Pause / cap",
      body: `${pause.campaign}: ${pause.reason}`,
      tone: "critical",
    });
  }

  const test = intel.classifications.find((c) => c.action === "test");
  if (test) {
    cards.push({
      title: "Test",
      body: `${test.campaign}: ${test.reason}`,
      tone: "warning",
    });
  }

  if (intel.leadGenCampaigns.length && intel.purchaseOnlyRoas !== null) {
    cards.push({
      title: "Read ROAS carefully",
      body: `Purchase-only ROAS is ${formatRatio(intel.purchaseOnlyRoas)} vs blended ${formatRatio(totals.roas)}. ${intel.leadGenCampaigns.join(", ")} convert with $0 value — CPA is the right lens there.`,
      tone: "warning",
    });
  } else if (intel.quality[0] && cards.length < 4) {
    cards.push({
      title: "Data caveat",
      body: intel.quality[0].message,
      tone: intel.quality[0].severity === "critical" ? "critical" : "warning",
    });
  }

  if (cards.length < 4) {
    cards.push({
      title: "Spend mix",
      body: intel.concentration.note,
      tone: intel.concentration.topShare >= 0.35 ? "warning" : "neutral",
    });
  }

  return cards.slice(0, 4);
}

export function buildIntelligence(metrics: ReportMetrics): CampaignIntelligence {
  const leadGenCampaigns = metrics.campaigns.filter(isLeadStyle).map((c) => c.campaign);
  const purchaseRows = metrics.campaigns.filter((c) => (c.revenue ?? 0) > 0);
  const purchaseSpend = purchaseRows.reduce((s, r) => s + r.spend, 0);
  const purchaseRevenue = purchaseRows.reduce((s, r) => s + (r.revenue ?? 0), 0);
  const purchaseOnlyRoas =
    purchaseSpend > 0 && purchaseRows.length > 0 ? purchaseRevenue / purchaseSpend : null;

  const classifications = metrics.campaigns.map((row) =>
    classifyCampaign(row, metrics.totals)
  );
  const reallocations = buildReallocations(metrics, classifications);
  const quality = qualityIssues(metrics);
  const channels = channelRollups(metrics);
  const conc = concentration(metrics);
  const anomalyFlags = anomalies(metrics, classifications);

  const partial: Omit<CampaignIntelligence, "cards"> = {
    quality,
    classifications,
    reallocations,
    concentration: conc,
    channels,
    anomalies: anomalyFlags,
    purchaseOnlyRoas,
    leadGenCampaigns,
  };

  return {
    ...partial,
    cards: buildCards(metrics, partial),
  };
}

export function compactIntelligence(intel: CampaignIntelligence) {
  return {
    cards: intel.cards,
    quality: intel.quality.map((q) => q.message),
    classifications: intel.classifications.map((c) => ({
      campaign: c.campaign,
      action: c.action,
      channel: c.inferredChannel,
      objective: c.objective,
      spendShare: Number(c.spendShare.toFixed(3)),
      vsCpaPct: c.vsCpaPct !== null ? Number(c.vsCpaPct.toFixed(3)) : null,
      vsCtrPct: c.vsCtrPct !== null ? Number(c.vsCtrPct.toFixed(3)) : null,
      vsCvrPct: c.vsCvrPct !== null ? Number(c.vsCvrPct.toFixed(3)) : null,
      vsRoasPct: c.vsRoasPct !== null ? Number(c.vsRoasPct.toFixed(3)) : null,
      volumeLimited: c.volumeLimited,
      reason: c.reason,
    })),
    reallocations: intel.reallocations,
    concentration: {
      ...intel.concentration,
      topShare: Number(intel.concentration.topShare.toFixed(3)),
      top3Share: Number(intel.concentration.top3Share.toFixed(3)),
      herfindahl: Number(intel.concentration.herfindahl.toFixed(3)),
    },
    channels: intel.channels.map((ch) => ({
      ...ch,
      spendShare: Number(ch.spendShare.toFixed(3)),
    })),
    anomalies: intel.anomalies,
    purchaseOnlyRoas: intel.purchaseOnlyRoas,
    leadGenCampaigns: intel.leadGenCampaigns,
  };
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function namesOverlap(a: string, b: string): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  const tokensA = new Set(na.split(" ").filter((t) => t.length > 3));
  const tokensB = nb.split(" ").filter((t) => t.length > 3);
  return tokensB.some((t) => tokensA.has(t));
}

export function compareBriefToCampaigns(
  extract: DocumentExtract,
  metrics: ReportMetrics
): BriefComparison {
  const intel = buildIntelligence(metrics);
  const aligned: string[] = [];
  const tensions: string[] = [];

  const briefChannels = extract.channels.map((c) => c.toLowerCase());
  for (const ch of intel.channels) {
    const mentioned = briefChannels.some((b) => namesOverlap(b, ch.channel));
    if (!mentioned) continue;

    if (ch.roas !== null && metrics.totals.roas !== null) {
      if (ch.roas >= metrics.totals.roas * 0.95) {
        aligned.push(
          `Brief highlights ${ch.channel}; CSV agrees on efficiency — ROAS ${formatRatio(ch.roas)} vs blended ${formatRatio(metrics.totals.roas)}.`
        );
      } else if (ch.roas < metrics.totals.roas * 0.7) {
        tensions.push(
          `Brief discusses ${ch.channel}, but CSV ROAS is ${formatRatio(ch.roas)} vs blended ${formatRatio(metrics.totals.roas)} (CPA ${formatCurrency(ch.cpa)}).`
        );
      }
      continue;
    }

    if (ch.cpa !== null && metrics.totals.cpa !== null) {
      if (ch.cpa <= metrics.totals.cpa * 1.15) {
        aligned.push(
          `Brief highlights ${ch.channel}; the CSV agrees — CPA ${formatCurrency(ch.cpa)} vs blended ${formatCurrency(metrics.totals.cpa)}.`
        );
      } else if (ch.cpa >= metrics.totals.cpa * 1.4) {
        tensions.push(
          `Brief discusses ${ch.channel}, but CSV CPA is ${formatCurrency(ch.cpa)} vs blended ${formatCurrency(metrics.totals.cpa)}.`
        );
      }
    }
  }

  const pauseNames = intel.classifications
    .filter((c) => c.action === "pause")
    .map((c) => c.campaign);
  const recText = extract.inDocRecommendations.join(" ").toLowerCase();
  if (
    pauseNames.length &&
    (recText.includes("pause") || recText.includes("shift") || recText.includes("underperform"))
  ) {
    aligned.push(
      `Brief asks to cut or shift underperformers; CSV pause candidates: ${pauseNames.slice(0, 3).join(", ")}.`
    );
  }

  const namedInBriefOnly = extract.namedCampaigns.filter(
    (name) => !metrics.campaigns.some((c) => namesOverlap(c.campaign, name))
  );
  const topCsvUnmentioned = [...metrics.campaigns]
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 5)
    .filter(
      (c) =>
        extract.namedCampaigns.length > 0 &&
        !extract.namedCampaigns.some((n) => namesOverlap(n, c.campaign))
    )
    .map((c) => c.campaign);

  return {
    aligned: aligned.slice(0, 5),
    tensions: tensions.slice(0, 5),
    namedInBriefOnly: namedInBriefOnly.slice(0, 6),
    topCsvUnmentioned: topCsvUnmentioned.slice(0, 5),
  };
}

export function suggestedCsvFollowUps(
  intel: CampaignIntelligence,
  question?: string
): string[] {
  const q = (question ?? "").toLowerCase();
  const options = [
    "Where should we reallocate budget this week, and what is the estimated impact?",
    "Which campaigns look like lead-gen (ignore ROAS) versus purchase?",
    "What is the funnel diagnosis — CTR vs conversion rate?",
    "Which lines have unreliable CPA because of low volume?",
    intel.classifications.find((c) => c.action === "pause")
      ? `Should we pause ${intel.classifications.find((c) => c.action === "pause")?.campaign}?`
      : "Which campaigns should we pause or cap?",
    intel.classifications.find((c) => c.action === "scale")
      ? `How hard can we scale ${intel.classifications.find((c) => c.action === "scale")?.campaign} without diminishing returns?`
      : "Which campaigns should we scale first?",
  ];
  return options.filter((item) => !q || !item.toLowerCase().includes(q.slice(0, 18))).slice(0, 3);
}
