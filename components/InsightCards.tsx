"use client";

import type { CampaignIntelligence, InsightCard, InsightTone } from "@/lib/types";

const TONE_STYLES: Record<InsightTone, string> = {
  positive: "border-[var(--accent)]/40 bg-[var(--accent-soft)]",
  warning: "border-amber-200 bg-amber-50",
  critical: "border-red-200 bg-red-50",
  neutral: "border-[var(--line)] bg-[var(--surface)]/80",
};

function Card({ card }: { card: InsightCard }) {
  return (
    <article
      className={`rounded-xl border px-4 py-3 ${TONE_STYLES[card.tone]}`}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-deep)]">
        {card.title}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ink)]">{card.body}</p>
    </article>
  );
}

export default function InsightCards({
  intelligence,
}: {
  intelligence: CampaignIntelligence;
}) {
  if (!intelligence.cards.length) return null;

  return (
    <section aria-label="Analyst insights" className="grid gap-3 sm:grid-cols-2">
      {intelligence.cards.map((card) => (
        <Card key={card.title} card={card} />
      ))}
    </section>
  );
}
