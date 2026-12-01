import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH, SCALE_INGEST } from "@/components/diagrams/presets/rag-scale";

// The one-off backfill of the archive (page rag-at-scale, "Technical mechanics"), from SCALE_INGEST and SCALE_ENRICH
// in presets/rag-scale.ts (rates illustrative there). Wall-clock time as bars on one hour axis:
//   parse text pages: 35.4M pages ÷ 20 pages/s a core = 491.7 core-hours, on 64 cores 7.7 h
//   layout + OCR:      7.2M pages ÷ 3 pages/s a GPU = 666.7 GPU-hours, on 8 GPUs 83.3 h (3.5 days)
//   embed:            25.6B tokens ÷ 50,000 tokens/s a GPU = 142.2 GPU-hours, on 8 GPUs 17.8 h
// Then the point: scanned pages are 7.2 / 42.6 = 17% of the pages and take 83.3 / (83.3 + 7.7) = 92% of the parse
// time. Cost line: OCR 666.7 × 2.50 = 1,667 USD; embedding 142.2 × 2.50 = 356 USD; LLM enrichment of every chunk
// 5,120 USD at list price, 2,560 USD through a batch interface.
// Steps: 1 text parsing · 2 OCR · 3 embedding · 4 the two shares and the cost.
//
// Geometry: names in a 170-wide column at x 20; bars from x 200 on an axis of 96 hours (4 days) = 600 units,
// 6.25 units an hour; short ticks every 24 hours above the bars. Tones (two plus neutral): parsing blue (documents), embedding pink.
// The OCR bar is the one highlight. No external facts in this figure.

const S = SCALE_INGEST;
const AX = { x: 200, w: 600, hours: 96, y: 40 } as const;
const hx = (h: number) => Math.round(AX.x + (AX.w * h) / AX.hours);
const BAR = { h: 34, gap: 22 } as const;
const barY = (i: number) => AX.y + 30 + i * (BAR.h + BAR.gap);
const hours = (h: number) => `${h.toFixed(1)} h`;
const usd = (v: number) => `${fmt(Math.round(v))} USD`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const textW = (label: string) => Math.round(label.length * 6.8 + 12);

const JOBS = [
  {
    id: "text",
    name: `Parse text pages\n${(SCALE_CORPUS.textPages / 1e6).toFixed(1)}M pages, ${S.cores} cores`,
    hours: S.textHours,
    tone: RAG_TONE.text,
  },
  {
    id: "ocr",
    name: `Layout + OCR\n${(SCALE_CORPUS.scannedPages / 1e6).toFixed(1)}M scans, ${S.gpus} GPUs`,
    hours: S.ocrHours,
    tone: RAG_TONE.text,
  },
  {
    id: "embed",
    name: `Embed chunks\n${(SCALE_CORPUS.embedTokens / 1e9).toFixed(1)}B tokens, ${S.gpus} GPUs`,
    hours: S.embedHours,
    tone: RAG_TONE.embedding,
  },
] as const;

const ticks: LayoutShape[] = [0, 24, 48, 72, 96].flatMap((h): LayoutShape[] => [
  {
    id: `t${h}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [hx(h), AX.y + 18],
      [hx(h), AX.y + 26],
    ],
    step: 1,
  },
  {
    id: `t${h}-l`,
    type: "text",
    x: hx(h) - 30,
    y: AX.y - 4,
    w: 60,
    h: 20,
    label: h === 0 ? "0 h" : `${h / 24} day${h > 24 ? "s" : ""}`,
    tone: RAG_TONE.infra,
    step: 1,
  },
]);

const bars: LayoutShape[] = JOBS.flatMap((j, i): LayoutShape[] => {
  const y = barY(i);
  const w = hx(j.hours) - AX.x;
  const value = `${hours(j.hours)}${j.id === "ocr" ? ` (${S.ocrDays.toFixed(1)} days)` : ""}`;
  // A long bar carries its value inside; a short one gets it to its right.
  const inside = w >= 200;
  const out: LayoutShape[] = [
    {
      id: `${j.id}-name`,
      type: "text",
      x: 20,
      y: y - 3,
      w: 170,
      h: 40,
      label: j.name,
      tone: RAG_TONE.infra,
      step: i + 1,
    },
    {
      id: `${j.id}-bar`,
      type: "cell",
      x: AX.x,
      y,
      w,
      h: BAR.h,
      label: inside ? value : undefined,
      tone: j.tone,
      fill: "pastel",
      highlight: j.id === "ocr" ? true : undefined,
      step: i + 1,
    },
  ];
  if (!inside) {
    out.push({
      id: `${j.id}-v`,
      type: "text",
      x: AX.x + w + 8,
      y: y + 7,
      w: textW(value),
      h: 20,
      label: value,
      tone: RAG_TONE.infra,
      step: i + 1,
    });
  }
  return out;
});

// Step 4: share of pages against share of parse time, two 100% bars.
const SHARE = { y: barY(JOBS.length) + 18, h: 30, gap: 12, w: AX.w } as const;
const shareRow = (i: number, id: string, name: string, scanned: number): LayoutShape[] => {
  const y = SHARE.y + i * (SHARE.h + SHARE.gap);
  const sw = Math.round(SHARE.w * scanned);
  return [
    { id: `${id}-name`, type: "text", x: 20, y: y + 5, w: 170, h: 20, label: name, tone: RAG_TONE.infra, step: 4 },
    {
      id: `${id}-scan`,
      type: "cell",
      x: AX.x,
      y,
      w: sw,
      h: SHARE.h,
      label: sw >= 120 ? `scanned ${pct(scanned)}` : pct(scanned),
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 4,
    },
    {
      id: `${id}-text`,
      type: "cell",
      x: AX.x + sw,
      y,
      w: SHARE.w - sw,
      h: SHARE.h,
      label: SHARE.w - sw >= 120 ? `text layer ${pct(1 - scanned)}` : pct(1 - scanned),
      tone: RAG_TONE.text,
      fill: "soft",
      quiet: true,
      step: 4,
    },
  ];
};

const costLabel = `One-off cost at ${S.gpuHourUsd.toFixed(2)} USD a GPU-hour: OCR ${usd(S.ocrUsd)}, embedding ${usd(S.embedUsd)}.\nLLM enrichment of every chunk: ${usd(SCALE_ENRICH.listUsd)} at list price, ${usd(SCALE_ENRICH.batchUsd)} as a batch job.`;

const spec: LayoutSpec = {
  kind: "layout",
  title: "The one-off backfill: where the hours go",
  width: 860,
  height: SHARE.y + 2 * (SHARE.h + SHARE.gap) + 50,
  steps: [
    {
      title: `Parse ${(SCALE_CORPUS.textPages / 1e6).toFixed(1)}M text pages on ${S.cores} cores: ${hours(S.textHours)}`,
    },
    {
      title: `Layout and OCR for ${(SCALE_CORPUS.scannedPages / 1e6).toFixed(1)}M scanned pages on ${S.gpus} GPUs: ${hours(S.ocrHours)}`,
    },
    { title: `Embed ${(SCALE_CORPUS.embedTokens / 1e9).toFixed(1)}B tokens on ${S.gpus} GPUs: ${hours(S.embedHours)}` },
    { title: `${pct(S.scannedPageShare)} of the pages take ${pct(S.ocrTimeShare)} of the parse time` },
  ],
  shapes: [
    ...ticks,
    ...bars,
    ...shareRow(0, "pages", "Share of pages", S.scannedPageShare),
    ...shareRow(1, "time", "Share of parse time", S.ocrTimeShare),
    {
      id: "cost",
      type: "text",
      x: 20,
      y: SHARE.y + 2 * (SHARE.h + SHARE.gap) + 2,
      w: 820,
      h: 40,
      label: costLabel,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
