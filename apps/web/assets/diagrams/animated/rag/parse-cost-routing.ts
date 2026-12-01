import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_ALL_OCR, SCALE_CORPUS, SCALE_INGEST } from "@/components/diagrams/presets/rag-scale";

// Routed parsing against everything through OCR (page document-parsing-and-layout, "Technical mechanics"). All
// numbers from SCALE_CORPUS and SCALE_INGEST in presets/rag-scale.ts (rates illustrative there):
//   pages: 42.6M = 35.4M with a text layer + 7.2M scanned (17%)
//   everything through layout + OCR: 42.6M ÷ 3 pages/s a GPU = 14.2M GPU-seconds = 3,944.4 GPU-hours;
//     on 8 GPUs 493.1 h = 20.5 days; at 2.50 USD a GPU-hour 9,861 USD          (local constant ALL_OCR, below)
//   routed: scans only through OCR: 7.2M ÷ 3 = 666.7 GPU-hours, on 8 GPUs 83.3 h = 3.5 days, 1,667 USD;
//     text pages on CPU: 35.4M ÷ 20 pages/s a core = 491.7 core-hours, on 64 cores 7.7 h (runs alongside)
//   saved: 3,944.4 − 666.7 = 3,277.8 GPU-hours, 3,944.4 ÷ 666.7 = 5.9 times fewer.
// Steps: 1 the page mix · 2 everything through OCR · 3 routed by tier (the two jobs run at the same time) · 4 hours
// and cost side by side.
//
// Geometry: names in a 170-wide column at x 20; bars from x 200 on an axis of 21 days = 600 units; short ticks every
// 7 days above the bars. Tones (two plus neutral): documents blue, the all-OCR bar red (the option that breaks the
// schedule). The routed OCR bar is the one highlight. No external facts in this figure.

/** Local constant, belongs in SCALE_INGEST: every page through layout + OCR. */
const ALL_OCR = SCALE_ALL_OCR;

const S = SCALE_INGEST;
const AX = { x: 200, w: 600, days: 21 } as const;
const dx = (days: number) => Math.round((AX.w * days) / AX.days);
const M = (n: number) => `${(n / 1e6).toFixed(1)}M`;
const usd = (v: number) => `${fmt(Math.round(v))} USD`;
const textW = (label: string) => Math.round(label.length * 6.8 + 12);

// Step 1: the page mix as one 100% bar.
const MIX = { y: 44, h: 34 } as const;
const scanW = Math.round(AX.w * S.scannedPageShare);
const mix: LayoutShape[] = [
  {
    id: "mix-name",
    type: "text",
    x: 20,
    y: MIX.y + 7,
    w: 170,
    h: 20,
    label: `${M(SCALE_CORPUS.pages)} pages`,
    tone: RAG_TONE.infra,
  },
  {
    id: "mix-text",
    type: "cell",
    x: AX.x,
    y: MIX.y,
    w: AX.w - scanW,
    h: MIX.h,
    label: `${M(SCALE_CORPUS.textPages)} with a text layer (${Math.round((1 - S.scannedPageShare) * 100)}%)`,
    tone: RAG_TONE.text,
    fill: "soft",
  },
  {
    id: "mix-scan",
    type: "cell",
    x: AX.x + AX.w - scanW,
    y: MIX.y,
    w: scanW,
    h: MIX.h,
    label: `${M(SCALE_CORPUS.scannedPages)} scans`,
    tone: RAG_TONE.text,
    fill: "pastel",
  },
];

// The days axis, shown from step 2.
const TICK_Y = 104;
const ticks: LayoutShape[] = [0, 7, 14, 21].flatMap((d): LayoutShape[] => [
  {
    id: `t${d}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [AX.x + dx(d), TICK_Y + 18],
      [AX.x + dx(d), TICK_Y + 26],
    ],
    step: 2,
  },
  {
    id: `t${d}-l`,
    type: "text",
    x: AX.x + dx(d) - 34,
    y: TICK_Y - 4,
    w: 68,
    h: 20,
    label: d === 0 ? "0 days" : `${d / 7} week${d > 7 ? "s" : ""}`,
    tone: RAG_TONE.infra,
    quiet: true,
    step: 2,
  },
]);

const BAR = { h: 34, gap: 22, y: TICK_Y + 32 } as const;
const JOBS = [
  {
    id: "all",
    name: `Everything via OCR\n${M(SCALE_CORPUS.pages)} pages, ${S.gpus} GPUs`,
    days: ALL_OCR.days,
    value: `${fmt(Math.round(ALL_OCR.gpuHours))} GPU-hours · ${ALL_OCR.days.toFixed(1)} days`,
    tone: RAG_TONE.failure,
    step: 2,
  },
  {
    id: "ocr",
    name: `Routed: scans to OCR\n${M(SCALE_CORPUS.scannedPages)} pages, ${S.gpus} GPUs`,
    days: S.ocrDays,
    value: `${fmt(Math.round(S.ocrGpuHours))} GPU-hours · ${S.ocrDays.toFixed(1)} days`,
    tone: RAG_TONE.text,
    step: 3,
  },
  {
    id: "text",
    name: `Routed: text layer\n${M(SCALE_CORPUS.textPages)} pages, ${S.cores} cores`,
    days: S.textHours / 24,
    value: `${fmt(Math.round(S.textCoreHours))} core-hours · ${S.textHours.toFixed(1)} hours`,
    tone: RAG_TONE.text,
    step: 3,
  },
] as const;

const bars: LayoutShape[] = JOBS.flatMap((j, i): LayoutShape[] => {
  const y = BAR.y + i * (BAR.h + BAR.gap);
  const w = Math.max(4, dx(j.days));
  const inside = w >= 260;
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
      quiet: j.id === "text",
      step: j.step,
    },
    {
      id: `${j.id}-bar`,
      type: "cell",
      x: AX.x,
      y,
      w,
      h: BAR.h,
      label: inside ? j.value : undefined,
      tone: j.tone,
      fill: "pastel",
      highlight: j.id === "ocr" ? true : undefined,
      quiet: j.id === "text",
      step: j.step,
    },
  ];
  if (!inside) {
    out.push({
      id: `${j.id}-v`,
      type: "text",
      x: AX.x + w + 8,
      y: y + 7,
      w: textW(j.value),
      h: 20,
      label: j.value,
      tone: RAG_TONE.infra,
      quiet: true,
      step: j.step,
    });
  }
  return out;
});

// Step 4: the two plans side by side.
const SUM = { y: BAR.y + JOBS.length * (BAR.h + BAR.gap) + 4, h: 48 } as const;
const summary: LayoutShape[] = [
  {
    id: "sum-all",
    type: "cell",
    x: AX.x,
    y: SUM.y,
    w: 290,
    h: SUM.h,
    label: `Everything via OCR: ${usd(ALL_OCR.usd)}`,
    sub: `${ALL_OCR.days.toFixed(1)} days on ${S.gpus} GPUs`,
    tone: RAG_TONE.failure,
    step: 4,
  },
  {
    id: "sum-routed",
    type: "cell",
    x: AX.x + 310,
    y: SUM.y,
    w: 290,
    h: SUM.h,
    label: `Routed: ${usd(S.ocrUsd)} of GPU time`,
    sub: `${S.ocrDays.toFixed(1)} days, plus ${fmt(Math.round(S.textCoreHours))} CPU core-hours`,
    tone: RAG_TONE.text,
    step: 4,
  },
  {
    id: "sum-name",
    type: "text",
    x: 20,
    y: SUM.y + 4,
    w: 170,
    h: 40,
    label: `${(ALL_OCR.gpuHours / S.ocrGpuHours).toFixed(1)} times fewer\nGPU-hours`,
    tone: RAG_TONE.infra,
    step: 4,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Routed parsing against everything through OCR",
  width: 860,
  height: SUM.y + SUM.h + 16,
  steps: [
    {
      title: `${M(SCALE_CORPUS.pages)} pages, ${Math.round(S.scannedPageShare * 100)}% of them scans with no text layer`,
    },
    { title: `Everything through OCR on ${S.gpus} GPUs: ${ALL_OCR.days.toFixed(1)} days` },
    {
      title: `Routed: OCR only for scans, ${S.ocrDays.toFixed(1)} days; text pages on CPU in ${S.textHours.toFixed(1)} hours`,
    },
    { title: `${fmt(Math.round(ALL_OCR.gpuHours))} GPU-hours become ${fmt(Math.round(S.ocrGpuHours))}` },
  ],
  shapes: [...mix, ...ticks, ...bars, ...summary],
};

export default spec;
