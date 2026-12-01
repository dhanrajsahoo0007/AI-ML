import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { LADDER, SCALE_CORPUS, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// The ladder (page rag-at-scale, "Mental model"): the same pipeline at four corpus sizes, from LADDER in
// presets/rag-scale.ts. One row per rung: documents, chunks, raw float32 vectors, the time to scan them all once for
// one question (exact search), and what breaks first at that rung.
//
// Working (all from LADDER; exact scan = float32 size ÷ 10 GB/s of memory bandwidth, SCALE_INDEX.scanGBPerSecond):
//   help centre   1,200 docs →   3,600 chunks →     22 MB →  2 ms
//   department  100,000 docs → 640,000 chunks →    2.6 GB → 0.26 s
//   archive         10M docs →     64M chunks →  262.1 GB → 26 s
//   web scale        1B docs →    6.4B chunks →   26.2 TB → 44 min
// What breaks, by rung: nothing (2 ms) · exact search (0.26 s a question) · one parser and one machine (7.2M scanned
// pages, SCALE_CORPUS.scannedPages; 112.1 GB of index in memory, SCALE_INDEX.memoryGB, cut into 4 shards) · memory
// itself (26.2 TB of raw vectors).
//
// Drawn: a header row of column titles, then one row per step. The size and time cells are shaded by
// log10 of their value (cell `weight`), so the growth reads at a glance. Geometry: columns from x 20, row height 52,
// gap 10. Tones (four plus neutral): documents and chunks blue, vectors pink, the index scan violet, breaks red (rung
// 1 neutral: nothing breaks there).
// No external facts in this figure.

const COLS = [
  { id: "rung", title: "Rung", w: 120 },
  { id: "docs", title: "Documents", w: 100 },
  { id: "chunks", title: "Chunks", w: 100 },
  { id: "raw", title: "Raw vectors", w: 104 },
  { id: "scan", title: "Exact scan", w: 96 },
  { id: "breaks", title: "What breaks first", w: 260 },
] as const;
const X0 = 20;
const GAP = 8;
const colX = (i: number) => X0 + COLS.slice(0, i).reduce((s, c) => s + c.w + GAP, 0);
const ROW = { y: 50, h: 52, gap: 10 } as const;
const rowY = (i: number) => ROW.y + i * (ROW.h + ROW.gap);

/** 1,200 → "1,200"; 10,000,000 → "10M"; 6.4e9 → "6.4B". */
const short = (n: number) =>
  n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e7 ? `${+(n / 1e6).toFixed(1)}M` : fmt(Math.round(n));
const size = (gb: number) =>
  gb >= 1_000 ? `${(gb / 1_000).toFixed(1)} TB` : gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(gb * 1_000)} MB`;
const time = (s: number) =>
  s >= 60
    ? `${Math.round(s / 60)} min`
    : s >= 1
      ? `${Math.round(s)} s`
      : s >= 0.1
        ? `${s.toFixed(2)} s`
        : `${Math.round(s * 1_000)} ms`;

/** Shade by log10 between the smallest and the largest value in the column (0.12..0.9). */
const shade = (v: number, all: number[]) => {
  const lo = Math.log10(Math.min(...all));
  const hi = Math.log10(Math.max(...all));
  return Math.round((0.12 + (0.78 * (Math.log10(v) - lo)) / (hi - lo)) * 100) / 100;
};

const NAMES = ["Help centre", "Department", "Archive", "Web scale"];
const BREAKS: { label: string; tone: LayoutTone }[] = [
  { label: `Nothing: scanning every\nvector takes ${time(LADDER[0].exactScanSeconds)}`, tone: RAG_TONE.infra },
  {
    label: `Exact search: ${time(LADDER[1].exactScanSeconds)} a question,\nso an ANN index is needed`,
    tone: RAG_TONE.failure,
  },
  {
    label: `One parser, one machine: ${(SCALE_CORPUS.scannedPages / 1e6).toFixed(1)}M\nscans, ${SCALE_INDEX.memoryGB.toFixed(1)} GB of index, ${SCALE_INDEX.shards} shards`,
    tone: RAG_TONE.failure,
  },
  { label: `Memory: ${size(LADDER[3].float32GB)} raw, so\ncompress and serve from disk`, tone: RAG_TONE.failure },
];

const rawAll = LADDER.map((r) => r.float32GB);
const scanAll = LADDER.map((r) => r.exactScanSeconds);

const header: LayoutShape[] = COLS.map((c, i) => ({
  id: `h-${c.id}`,
  type: "text",
  x: colX(i),
  y: 18,
  w: c.w,
  h: 20,
  label: c.title,
  tone: RAG_TONE.infra,
  step: 1,
}));

const rows: LayoutShape[] = LADDER.flatMap((r, i): LayoutShape[] => {
  const y = rowY(i);
  const step = i + 1;
  return [
    {
      id: `r${i}-rung`,
      type: "box",
      x: colX(0),
      y,
      w: COLS[0].w,
      h: ROW.h,
      label: NAMES[i],
      tone: RAG_TONE.infra,
      step,
    },
    {
      id: `r${i}-docs`,
      type: "cell",
      x: colX(1),
      y,
      w: COLS[1].w,
      h: ROW.h,
      label: short(r.docs),
      tone: RAG_TONE.text,
      quiet: true,
      step,
    },
    {
      id: `r${i}-chunks`,
      type: "cell",
      x: colX(2),
      y,
      w: COLS[2].w,
      h: ROW.h,
      label: short(r.chunks),
      tone: RAG_TONE.text,
      quiet: true,
      step,
    },
    {
      id: `r${i}-raw`,
      type: "cell",
      x: colX(3),
      y,
      w: COLS[3].w,
      h: ROW.h,
      label: size(r.float32GB),
      tone: RAG_TONE.embedding,
      weight: shade(r.float32GB, rawAll),
      quiet: true,
      step,
    },
    {
      id: `r${i}-scan`,
      type: "cell",
      x: colX(4),
      y,
      w: COLS[4].w,
      h: ROW.h,
      label: time(r.exactScanSeconds),
      tone: RAG_TONE.store,
      weight: shade(r.exactScanSeconds, scanAll),
      quiet: true,
      step,
    },
    {
      id: `r${i}-breaks`,
      type: "box",
      x: colX(5),
      y,
      w: COLS[5].w,
      h: ROW.h,
      label: BREAKS[i].label,
      tone: BREAKS[i].tone,
      fill: i === 0 ? "paper" : "pastel",
      step,
    },
  ];
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The same pipeline at four sizes",
  width: 860,
  height: rowY(4) + 34,
  steps: LADDER.map((r, i) => ({
    title: `${NAMES[i]}: ${short(r.docs)} documents, ${short(r.chunks)} chunks, exact scan ${time(r.exactScanSeconds)}`,
  })),
  shapes: [
    ...header,
    ...rows,
    {
      id: "note",
      type: "text",
      x: X0,
      y: rowY(4) + 4,
      w: 820,
      h: 20,
      label: `Vectors: ${fmt(SCALE_INDEX.dims)} float32 numbers (help centre: ${fmt(CORPUS.dims)}). Exact scan = raw size ÷ ${SCALE_INDEX.scanGBPerSecond} GB/s, illustrative.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
