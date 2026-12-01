import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH } from "@/components/diagrams/presets/rag-scale";

// What LLM enrichment of the archive costs (page metadata-extraction-and-enrichment, "Technical mechanics"), from
// SCALE_ENRICH in presets/rag-scale.ts (the small model at 0.10 USD a million input and 0.50 USD a million output
// tokens, the site's price list). Working:
//   per chunk, list:   64M × (400 + 100) = 32.0B input × 0.10 + 3.84B output × 0.50 = 3,200 + 1,920 = 5,120 USD
//   per chunk, batch:  5,120 × 0.5 = 2,560 USD (Anthropic's Message Batches API documents a 50 percent cut, checked
//                      2026-12-01 at platform.claude.com/docs/en/build-with-claude/batch-processing)
//   per document, list: 10M calls, 22.3B input × 0.10 + 0.6B output × 0.50 = 2,530 USD
//   per document, batch: 2,530 × 0.5 = 1,265 USD (local constant)
//   upkeep: 1% of chunks change a week (illustrative, the help centre's FRESHNESS rate); with a content-hash cache only
//   they are re-enriched: 2,560 × 1% = 25.6 USD a week (local constant).
// Steps: 1 per chunk at list price · 2 through a batch interface · 3 one call per document · 4 weekly upkeep.
//
// Geometry: names in a 170-wide column at x 20; bars from x 200 on an axis of 6,000 USD = 600 units. Tones (one plus
// neutral): every bar green (the LLM's bill). The upkeep bar is the one highlight. Short bars carry their value to
// their right.

const AX = { x: 200, w: 600, max: 6_000 } as const;
const ux = (usd: number) => Math.max(4, Math.round((AX.w * usd) / AX.max));
const WEEKLY_CHANGE = 0.01; // illustrative
const perDocBatch = SCALE_ENRICH.perDocListUsd * SCALE_ENRICH.batchDiscount; // 1,265
const weekly = SCALE_ENRICH.batchUsd * WEEKLY_CHANGE; // 25.6
const usd = (v: number) => `${v < 100 ? v.toFixed(1) : fmt(Math.round(v))} USD`;

const BARS = [
  { id: "chunk-list", name: "Per chunk, list", v: SCALE_ENRICH.listUsd, step: 1 },
  { id: "chunk-batch", name: "Per chunk, batch", v: SCALE_ENRICH.batchUsd, step: 2 },
  { id: "doc-list", name: "Per document, list", v: SCALE_ENRICH.perDocListUsd, step: 3 },
  { id: "doc-batch", name: "Per document, batch", v: perDocBatch, step: 3 },
  { id: "weekly", name: "A week of changes", v: weekly, step: 4 },
] as const;
const BAR = { y: 40, h: 34, gap: 18 } as const;
const barY = (i: number) => BAR.y + i * (BAR.h + BAR.gap);

const bars: LayoutShape[] = BARS.flatMap((b, i): LayoutShape[] => {
  const y = barY(i);
  const w = ux(b.v);
  const inside = w >= 110;
  return [
    {
      id: `${b.id}-name`,
      type: "text",
      x: 20,
      y: y + 7,
      w: 170,
      h: 20,
      label: b.name,
      tone: RAG_TONE.infra,
      step: b.step,
    },
    {
      id: b.id,
      type: "cell",
      x: AX.x,
      y,
      w,
      h: BAR.h,
      label: inside ? usd(b.v) : undefined,
      tone: RAG_TONE.answer,
      fill: "pastel",
      highlight: b.id === "weekly" ? true : undefined,
      quiet: b.id === "doc-batch" ? true : undefined,
      step: b.step,
    },
    ...(inside
      ? []
      : [
          {
            id: `${b.id}-v`,
            type: "text" as const,
            x: AX.x + w + 10,
            y: y + 7,
            w: 90,
            h: 20,
            label: usd(b.v),
            tone: RAG_TONE.infra,
            step: b.step,
          },
        ]),
  ];
});

const spec: LayoutSpec = {
  kind: "layout",
  title: `LLM enrichment of ${SCALE_CORPUS.chunks / 1e6}M chunks: what it costs`,
  width: 860,
  height: barY(BARS.length) + 50,
  steps: [
    { title: `Every chunk at list price: ${usd(SCALE_ENRICH.listUsd)}` },
    { title: `Through a batch interface at half price: ${usd(SCALE_ENRICH.batchUsd)}` },
    { title: `One call per document instead of per chunk: ${usd(SCALE_ENRICH.perDocListUsd)} list` },
    { title: `After the backfill, a content-hash cache pays only for changes: ${usd(weekly)} a week` },
  ],
  shapes: [
    ...bars,
    {
      id: "note",
      type: "text",
      x: 20,
      y: barY(BARS.length) + 4,
      w: 820,
      h: 40,
      label: `Small model, ${SCALE_ENRICH.instructionTokens}-token instruction, ${SCALE_ENRICH.outputTokens} tokens out a call.\nThe weekly line assumes 1% of chunks change (illustrative) and are re-enriched as a batch.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
