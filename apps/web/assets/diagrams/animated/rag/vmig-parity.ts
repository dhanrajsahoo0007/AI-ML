import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ADVANCED, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Parity between the old store (pgvector) and the new one before any user reads it (page
// rag-scenario-vector-store-migration, "Technical mechanics: parity"). Two measures on the same sample: recall@100 of
// each store against exact search (is each store correct?) and overlap@100 between the stores (do they agree?), with
// the bound that links them, read per filter slice.
// Steps: 1 the sample and its exact top 100 · 2 recall@100 of each store · 3 the overlap bound · 4 overlap by filter
// slice · 5 the verdict.
//
// Local constants (ILLUSTRATIVE; candidates for the preset):
// - SAMPLE = 1,000 shadow questions with their filters, in five slices of 400, 250, 150, 100 and 100.
// - Recall@100 against exact search: old 0.95, new 0.96.
// - Mean overlap@100 by slice: no filter 0.94, department 0.93, date range 0.92, status ≠ superseded 0.86, excludes a
//   group 0.64 (the two filter translations of vmig-traps.ts).
// Working:
// - Exact top 100 by brute force: SAMPLE × SCALE_INDEX.exactScanSeconds 26.2 s = 26,214 s = 7.3 hours.
// - The bound: if each store finds a share r of the exact top k, the two lists share at least (r_old + r_new − 1) × k
//   items, so overlap@100 ≥ 0.95 + 0.96 − 1 = 0.91. A slice below it has a cause other than approximate search.
// - k = ADVANCED.candidates, 100: the list the reranker reads.
//
// Geometry: names in a 200-wide column at x 20; one value axis from x 240, 480 wide, for 0.5 to 1.0; values at x 735.
// Tones (three plus neutral): recall and overlap bars lime (scores), the sample violet (stores), slices below the bound
// red. The worst slice is the one highlight. No external facts in this figure.

const SAMPLE = 1_000;
const K = ADVANCED.candidates; // 100
const RECALL = { old: 0.95, neu: 0.96 } as const;
const bound = RECALL.old + RECALL.neu - 1; // 0.91
const SLICES = [
  { id: "none", name: "No filter", n: 400, overlap: 0.94 },
  { id: "dept", name: "Department", n: 250, overlap: 0.93 },
  { id: "date", name: "Date range", n: 150, overlap: 0.92 },
  { id: "status", name: "Status ≠ superseded", n: 100, overlap: 0.86 },
  { id: "group", name: "Excludes a group", n: 100, overlap: 0.64 },
] as const;
const exactHours = (SAMPLE * SCALE_INDEX.exactScanSeconds) / 3_600; // 7.3

const AX = { x: 240, w: 480 } as const;
const R = { lo: 0.5, hi: 1 } as const;
const rx = (v: number) => Math.round(AX.x + ((v - R.lo) / (R.hi - R.lo)) * AX.w);
const VAL_X = 735;
const ROW_H = 28;
const PITCH = 36;

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  step: number,
  quiet?: boolean,
  tone?: LayoutTone
): LayoutShape => ({ id, type: "text", x, y, w, h: 20, label, tone: tone ?? RAG_TONE.infra, step, quiet });

const ticks = (prefix: string, y: number, step: number): LayoutShape[] =>
  [0.5, 0.6, 0.7, 0.8, 0.9, 1].flatMap((v): LayoutShape[] => [
    {
      id: `${prefix}-t${v}`,
      type: "path",
      x: 0,
      y: 0,
      points: [
        [rx(v), y + 18],
        [rx(v), y + 24],
      ],
      step,
      quiet: true,
    },
    text(`${prefix}-tl${v}`, rx(v) - 25, y, 50, v.toFixed(1), step, true),
  ]);

const bar = (
  id: string,
  y: number,
  v: number,
  tone: LayoutTone,
  step: number,
  extra: Partial<LayoutShape> = {}
): LayoutShape => ({
  id,
  type: "cell",
  x: AX.x,
  y,
  w: rx(v) - AX.x,
  h: ROW_H,
  label: v.toFixed(2),
  tone,
  fill: "pastel",
  step,
  ...extra,
});

// Step 1: the sample.
const sample: LayoutShape = {
  id: "sample",
  type: "box",
  x: 20,
  y: 16,
  w: 840,
  h: 48,
  label: `Sample: ${fmt(SAMPLE)} real questions with their filters, exact top ${K} from float32 in PostgreSQL`,
  sub: `${fmt(SAMPLE)} × ${SCALE_INDEX.exactScanSeconds.toFixed(1)} s of exact search = ${exactHours.toFixed(1)} hours`,
  tone: RAG_TONE.store,
  fill: "soft",
  step: 1,
};

// Step 2: recall of each store against exact search.
const RECALL_TOP = 84;
const recallRowY = (i: number) => RECALL_TOP + 52 + i * PITCH;
const recallBlock: LayoutShape[] = [
  text("recall-head", 20, RECALL_TOP, 700, `Is each store correct? Recall@${K} against exact search`, 2),
  ...ticks("rt", RECALL_TOP + 22, 2),
  text("old-name", 20, recallRowY(0) + 4, 200, "Old: pgvector", 2, true),
  bar("old-bar", recallRowY(0), RECALL.old, RAG_TONE.rank, 2, { quiet: true }),
  text("neu-name", 20, recallRowY(1) + 4, 200, "New store", 2, true),
  bar("neu-bar", recallRowY(1), RECALL.neu, RAG_TONE.rank, 2),
  text("recall-v", VAL_X, recallRowY(0) + 22, 125, "both approximate", 2, true),
];

// Steps 3 and 4: overlap between the stores, by slice, against the bound.
const OV_TOP = recallRowY(1) + ROW_H + 26;
const sliceY = (i: number) => OV_TOP + 52 + i * PITCH;
const lastY = sliceY(SLICES.length - 1) + ROW_H;
const overlapBlock: LayoutShape[] = [
  text("ov-head", 20, OV_TOP, 700, `Do they agree? Overlap@${K} between the stores, by filter slice`, 3),
  ...ticks("ot", OV_TOP + 22, 3),
  {
    id: "bound",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [rx(bound), OV_TOP + 46],
      [rx(bound), lastY + 6],
    ],
    dashed: true,
    tone: RAG_TONE.infra,
    step: 3,
  },
  text(
    "bound-l",
    rx(bound) - 150,
    lastY + 8,
    300,
    `bound ${RECALL.old} + ${RECALL.neu} − 1 = ${bound.toFixed(2)}`,
    3,
    true
  ),
  ...SLICES.flatMap((s, i): LayoutShape[] => {
    const below = s.overlap < bound;
    return [
      text(`${s.id}-name`, 20, sliceY(i) + 4, 200, s.name, 4, true),
      bar(`${s.id}-bar`, sliceY(i), s.overlap, below ? RAG_TONE.failure : RAG_TONE.rank, 4, {
        quiet: s.id === "group" ? undefined : true,
        highlight: s.id === "group" ? true : undefined,
      }),
      text(`${s.id}-v`, VAL_X, sliceY(i) + 4, 125, `${s.n} questions`, 4, true),
    ];
  }),
];

const verdictY = lastY + 40;
const verdict: LayoutShape = {
  id: "verdict",
  type: "box",
  x: 20,
  y: verdictY,
  w: 840,
  h: 44,
  label: "Below the bound is a bug, not noise: fix the group and status filters, re-run, then shadow",
  tone: RAG_TONE.infra,
  fill: "soft",
  step: 5,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "Parity before any user: each store against exact search, then the two stores against each other",
  width: 880,
  height: verdictY + 44 + 16,
  steps: [
    {
      title: `The sample: ${fmt(SAMPLE)} real questions, exact top ${K} from PostgreSQL in ${exactHours.toFixed(1)} hours`,
    },
    { title: `Recall@${K} against exact search: ${RECALL.old} old, ${RECALL.neu} new; both are approximate` },
    { title: `Two correct stores still differ: overlap@${K} should be at least ${bound.toFixed(2)}` },
    { title: "By slice: two filters fall below the bound" },
    { title: "Verdict: fix the two filter translations and re-run before the shadow" },
  ],
  shapes: [sample, ...recallBlock, ...overlapBlock, verdict],
};

export default spec;
