import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_INGEST, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// The decision rule for switching embedding models (page rag-scenario-embedding-model-change, "Core concepts"): three
// tests on one figure. 1 the measured gain, 2 no source worse beyond its margin, 3 the one-off cost, 4 payback against a
// horizon, 5 the verdict.
//
// Local constants (ILLUSTRATIVE; the coordinator may move them into presets/rag-scale.ts):
// - The paired comparison is the evaluation page's example (rag-retrieval-evaluation, "How sure is a difference?"):
//   1,000 golden questions with one labelled chunk each, so recall@5 is 0 or 1 a question. Candidate B against model A:
//   45 questions improve, 15 get worse, 940 tie. Mean difference = (45 − 15) ÷ 1,000 = 0.030. Per-question variance =
//   (45 + 15) ÷ 1,000 − 0.030² = 0.0591, standard deviation 0.243. 95% margin = 1.96 × 0.243 ÷ sqrt(1,000) = ±0.015,
//   so the gain lies between 0.015 and 0.045.
// - Per source (200 questions each, as on that page): changes +0.06, +0.03, +0.02, +0.05, −0.01 (mean 0.030). With the
//   same per-question spread the margin at n = 200 is 1.96 × 0.243 ÷ sqrt(200) = ±0.034, so the tickets drop of 0.01
//   is inside its margin: not a measured loss, but the slice to watch in the canary.
// - Days both indexes run: backfill 2 + parity 1 + shadow 7 + canary 4 + rollback window 14 = 28 (same phases as
//   emb-switch-timeline.ts). Payback horizon: 180 days.
// From the presets:
// - Re-embed: SCALE_INGEST.embedGpuHours 142.2 × 2.50 USD = 355.6 USD.
// - Second index: SCALE_INDEX.nodes 12 × 1.20 USD an hour × 24 = SCALE_COST.indexPerDay 345.6 USD a day × 28 =
//   9,676.8 USD. One-off total 10,032.4 USD; the second index is 96% of it.
// - Value of a question that now gets its evidence: at least what answering it costs, SCALE_COST.searched 0.00846 USD
//   (a floor, illustrative). Rescued a day: SCALE_COST.searchedPerDay 700,000 × 0.015 = 10,500 at the lower bound,
//   × 0.030 = 21,000 at the mean. Value a day 88.8 and 177.6 USD; payback 10,032.4 ÷ 88.8 = 113 days and 56 days.
//
// Geometry: names in a 190-wide column at x 20; one value axis per block from x 230, 480 wide; values in a column at
// x 722. Recall axis −0.06 to +0.10 (3,000 units per 1.0). Tones (three plus neutral): recall changes lime (ranking and
// scores), the re-embed bar pink (embeddings), the second index violet (stores). The overall interval is the one
// highlight. No external facts in this figure.

const PAIRED = { n: 1_000, improve: 45, worse: 15 } as const;
const SOURCE_N = 200;
const SOURCES = [
  { id: "contracts", name: "Contracts", delta: 0.06 },
  { id: "office", name: "Office documents", delta: 0.03 },
  { id: "sheets", name: "Spreadsheets", delta: 0.02 },
  { id: "chat", name: "Chat exports", delta: 0.05 },
  { id: "tickets", name: "Tickets and email", delta: -0.01 },
] as const;
const DUAL_INDEX_DAYS = 2 + 1 + 7 + 4 + 14; // 28
const HORIZON_DAYS = 180;

const mean = (PAIRED.improve - PAIRED.worse) / PAIRED.n; // 0.030
const sd = Math.sqrt((PAIRED.improve + PAIRED.worse) / PAIRED.n - mean * mean); // 0.243
const margin = (n: number) => (1.96 * sd) / Math.sqrt(n); // 0.015 at 1,000; 0.034 at 200
// Rounded to three places, as the evaluation page quotes it (0.015 to 0.045).
const low = Math.round((mean - margin(PAIRED.n)) * 1_000) / 1_000; // 0.015
const embedUsd = SCALE_INGEST.embedUsd; // 355.6
const indexUsd = SCALE_COST.indexPerDay * DUAL_INDEX_DAYS; // 9,676.8
const oneOff = embedUsd + indexUsd; // 10,032.4
const valueLow = SCALE_COST.searchedPerDay * low * SCALE_COST.searched; // 88.8 a day
const valueMean = SCALE_COST.searchedPerDay * mean * SCALE_COST.searched; // 177.6 a day
const paybackLow = oneOff / valueLow; // 113
const paybackMean = oneOff / valueMean; // 56.5, drawn as 56

const AX = { x: 230, w: 480 } as const;
const VAL_X = 722;
const R = { lo: -0.06, hi: 0.1 } as const;
const rx = (v: number) => Math.round(AX.x + ((v - R.lo) / (R.hi - R.lo)) * AX.w);
const signed = (v: number, d = 2) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const usd = (v: number) => `${fmt(Math.round(v))} USD`;
const ROW_H = 28;

const text = (id: string, x: number, y: number, w: number, label: string, step: number, h = 20): LayoutShape => ({
  id,
  type: "text",
  x,
  y,
  w,
  h,
  label,
  tone: RAG_TONE.infra,
  step,
});

// Block 1 and 2: recall change per question, overall and per source.
const recallTop = 72;
const sourceY = (i: number) => recallTop + 44 + i * 36;
const interval = (id: string, y: number, d: number, m: number, step: number, hl?: boolean): LayoutShape[] => [
  {
    id: `${id}-ci`,
    type: "cell",
    x: rx(d - m),
    y,
    w: rx(d + m) - rx(d - m),
    h: ROW_H,
    tone: RAG_TONE.rank,
    fill: hl ? "pastel" : "soft",
    highlight: hl ? true : undefined,
    step,
  },
  {
    id: `${id}-pt`,
    type: "circle",
    x: rx(d),
    y: y + ROW_H / 2,
    w: 10,
    tone: RAG_TONE.rank,
    fill: "pastel",
    step,
    quiet: true,
  },
];

const recallTicks: LayoutShape[] = [-0.04, 0, 0.04, 0.08].flatMap((v): LayoutShape[] => [
  {
    id: `rt${v}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [rx(v), recallTop - 10],
      [rx(v), recallTop - 4],
    ],
    step: 1,
  },
  text(`rt${v}-l`, rx(v) - 30, recallTop - 32, 60, v === 0 ? "0" : signed(v), 1),
]);

const recallBlock: LayoutShape[] = [
  text("recall-head", AX.x - 10, 14, 500, "Change in recall@5, model B minus model A (95% margin)", 1),
  ...recallTicks,
  {
    id: "zero",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [rx(0), recallTop - 4],
      [rx(0), sourceY(SOURCES.length - 1) + ROW_H + 4],
    ],
    dashed: true,
    step: 1,
  },
  text("all-name", 20, recallTop + 4, 190, `All ${fmt(PAIRED.n)} questions`, 1),
  ...interval("all", recallTop, mean, margin(PAIRED.n), 1, true),
  text("all-v", VAL_X, recallTop + 4, 130, `${signed(mean, 3)} ± ${margin(PAIRED.n).toFixed(3)}`, 1),
  ...SOURCES.flatMap((s, i): LayoutShape[] => [
    text(`${s.id}-name`, 20, sourceY(i) + 4, 190, `${s.name} (${SOURCE_N})`, 2),
    ...interval(s.id, sourceY(i), s.delta, margin(SOURCE_N), 2),
    text(`${s.id}-v`, VAL_X, sourceY(i) + 4, 130, `${signed(s.delta)} ± ${margin(SOURCE_N).toFixed(3)}`, 2),
  ]),
];

// Block 3: the one-off cost, one USD axis.
const EMBED_V = `${usd(embedUsd)}, ${SCALE_INGEST.embedGpuHours.toFixed(1)} GPU-hours`;
const costTop = sourceY(SOURCES.length - 1) + ROW_H + 30;
const ux = (v: number) => Math.round((AX.w * v) / 10_500);
const costBlock: LayoutShape[] = [
  text("cost-head", AX.x - 10, costTop, 500, `One-off cost: ${usd(oneOff)}`, 3),
  text("embed-name", 20, costTop + 30, 190, "Re-embed 25.6B tokens", 3),
  {
    id: "embed-bar",
    type: "cell",
    x: AX.x,
    y: costTop + 26,
    w: ux(embedUsd),
    h: ROW_H,
    tone: RAG_TONE.embedding,
    fill: "pastel",
    step: 3,
  },
  text("embed-v", AX.x + ux(embedUsd) + 8, costTop + 30, EMBED_V.length * 7 + 10, EMBED_V, 3),
  text("index-name", 20, costTop + 66, 190, `Second index, ${DUAL_INDEX_DAYS} days`, 3),
  {
    id: "index-bar",
    type: "cell",
    x: AX.x,
    y: costTop + 62,
    w: ux(indexUsd),
    h: ROW_H,
    label: usd(indexUsd),
    tone: RAG_TONE.store,
    fill: "pastel",
    step: 3,
  },
  text("index-v", VAL_X, costTop + 66, 130, `${SCALE_INDEX.nodes} nodes more`, 3),
];

// Block 4: payback in days against the horizon.
const payTop = costTop + 112;
const dx = (days: number) => Math.round((AX.w * days) / 200);
const payRow = (id: string, i: number, name: string, days: number, value: number): LayoutShape[] => {
  const y = payTop + 26 + i * 36;
  return [
    text(`${id}-name`, 20, y + 4, 190, name, 4),
    {
      id: `${id}-bar`,
      type: "cell",
      x: AX.x,
      y,
      w: dx(days),
      h: ROW_H,
      label: `${Math.round(days)} days`,
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 4,
    },
    text(`${id}-v`, VAL_X, y + 4, 130, `${value.toFixed(1)} USD a day`, 4),
  ];
};
const payBlock: LayoutShape[] = [
  text(
    "pay-head",
    AX.x - 10,
    payTop,
    500,
    `Days to pay back, at ${SCALE_COST.searched.toFixed(5)} USD a rescued question`,
    4
  ),
  ...payRow("low", 0, `Low: ${fmt(SCALE_COST.searchedPerDay * low)} a day`, paybackLow, valueLow),
  ...payRow("mean", 1, `Mean: ${fmt(SCALE_COST.searchedPerDay * mean)} a day`, paybackMean, valueMean),
  {
    id: "horizon",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [AX.x + dx(HORIZON_DAYS), payTop + 20],
      [AX.x + dx(HORIZON_DAYS), payTop + 26 + 36 + ROW_H + 6],
    ],
    dashed: true,
    tone: RAG_TONE.infra,
    step: 4,
  },
  text("horizon-l", AX.x + dx(HORIZON_DAYS) - 75, payTop + 26 + 36 + ROW_H + 8, 150, `horizon ${HORIZON_DAYS} days`, 4),
];

const verdictY = payTop + 26 + 36 + ROW_H + 40;
const verdict: LayoutShape = {
  id: "verdict",
  type: "box",
  x: 20,
  y: verdictY,
  w: 820,
  h: 44,
  label: `Switch: the gain clears its margin, no source is worse beyond its own, payback ${Math.round(paybackLow)} of ${HORIZON_DAYS} days`,
  tone: RAG_TONE.infra,
  fill: "soft",
  step: 5,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "Should we switch? The decision rule with a measured gain, its margin and payback",
  width: 860,
  height: verdictY + 44 + 16,
  steps: [
    {
      title: `The paired gain on ${fmt(PAIRED.n)} questions: ${signed(mean, 3)}, margin ±${margin(PAIRED.n).toFixed(3)}`,
    },
    { title: `Per source: tickets fell 0.01, inside its ±${margin(SOURCE_N).toFixed(3)} margin` },
    {
      title: `The one-off cost: ${usd(oneOff)}, ${Math.round((indexUsd / oneOff) * 100)}% of it the second index`,
    },
    { title: `Payback: ${Math.round(paybackLow)} days at the lower bound, ${Math.round(paybackMean)} at the mean` },
    { title: `Switch: every test passes inside the ${HORIZON_DAYS}-day horizon` },
  ],
  shapes: [...recallBlock, ...costBlock, ...payBlock, verdict],
};

export default spec;
