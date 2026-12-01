import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_LATENCY } from "@/components/diagrams/presets/rag-scale";
import { FONTS, measureText } from "@/components/diagrams/text-width";

// The latency budget of one searched question at the archive (page rag-production-operations, "Mental model"), from
// SCALE_LATENCY in presets/rag-scale.ts (illustrative stage times there). Every number is read from the preset:
//   router 5 / 10 · cache lookup 5 / 15 · embed 20 / 40 · filter + hybrid search 40 / 90 · rerank 120 / 200 ·
//   build the prompt 2 / 5 · first token 400 / 900 (p50 / p95, ms)
//   p50 to the first token: 5 + 5 + 20 + 40 + 120 + 2 + 400 = 592 ms; before the model 192 ms; model 400 / 592 = 68%.
//   p95 to the first token: the sum of stage p95s, 1,260 ms, is an upper bound (every stage slow at once); treating the
//   tails as independent gives 592 + sqrt(5² + 10² + 20² + 50² + 80² + 3² + 500²) = 592 + 509 = 1,101 ms.
// Steps: 1 the six stages before the model at p50 · 2 the first token, the 592 ms total and the model's 68% ·
//        3 each stage's p95 · 4 the two p95 totals.
//
// Geometry: names in a 170-wide column at x 20; bars from x 200 on one axis of 0 to 1,300 ms = 494 units
// (0.38 units a millisecond), a bar at least 6 units wide (a p95 tail under 6 units is not drawn); a p50 value column at x 712 and a p95 column at x 788.
// Rows 32 tall, 8 apart. Tones (four plus neutral): router, cache and prompt neutral; embedding pink; search teal
// (keyword index and filter); rerank lime; the model green. The model's p50 segment in the total is the one highlight.
// No external facts in this figure.

const L = SCALE_LATENCY;
const AX = { x: 200, w: 494, ms: 1_300 } as const;
const msx = (ms: number) => Math.max(6, Math.round((AX.w * ms) / AX.ms));
const ROW = { h: 32, gap: 8, top: 64 } as const;
const rowY = (i: number) => ROW.top + i * (ROW.h + ROW.gap);
const COL = { p50: 712, p95: 788, w: 64 } as const;
const textW = (label: string) => Math.ceil(measureText(label, FONTS.shapeText)) + 12;

const TONE: Record<(typeof L.stages)[number]["id"], LayoutTone> = {
  router: RAG_TONE.infra,
  cache: RAG_TONE.infra,
  embed: RAG_TONE.embedding,
  search: RAG_TONE.keyword,
  rerank: RAG_TONE.rank,
  prompt: RAG_TONE.infra,
  firstToken: RAG_TONE.answer,
};

const ms = (v: number) => `${fmt(Math.round(v))} ms`;
const modelShare = `${Math.round(L.llmShareOfTtft * 100)}%`;
const firstToken = L.stages.find((s) => s.id === "firstToken")!;
const tailSum = Math.round(L.ttftP95 - L.ttftP50); // 509

const header: LayoutShape[] = [
  { id: "h-stage", type: "text", x: 20, y: 30, w: 170, h: 20, label: "Stage", tone: RAG_TONE.infra, step: 1 },
  {
    id: "h-axis",
    type: "text",
    x: AX.x,
    y: 30,
    w: 300,
    h: 20,
    label: "Time on one axis, 0 to 1,300 ms",
    tone: RAG_TONE.infra,
    step: 1,
  },
  { id: "h-p50", type: "text", x: COL.p50, y: 30, w: COL.w, h: 20, label: "p50", tone: RAG_TONE.infra, step: 1 },
  { id: "h-p95", type: "text", x: COL.p95, y: 30, w: COL.w, h: 20, label: "p95", tone: RAG_TONE.infra, step: 3 },
];

const stageRows: LayoutShape[] = L.stages.flatMap((s, i): LayoutShape[] => {
  const y = rowY(i);
  const w50 = msx(s.p50);
  const w95 = msx(s.p95) - w50;
  const step50 = s.id === "firstToken" ? 2 : 1;
  // A tail narrower than 6 units would draw as a sliver beside the p50 bar; the p95 column still carries its value.
  const tail: LayoutShape[] =
    w95 >= 6
      ? [
          {
            id: `${s.id}-tail`,
            type: "cell",
            x: AX.x + w50,
            y,
            w: w95,
            h: ROW.h,
            tone: TONE[s.id],
            fill: "soft",
            quiet: s.id !== "firstToken" ? true : undefined,
            step: 3,
          },
        ]
      : [];
  return [
    {
      id: `${s.id}-name`,
      type: "text",
      x: 20,
      y: y + 6,
      w: 170,
      h: 20,
      label: s.label,
      tone: RAG_TONE.infra,
      step: step50,
    },
    { id: `${s.id}-p50`, type: "cell", x: AX.x, y, w: w50, h: ROW.h, tone: TONE[s.id], fill: "pastel", step: step50 },
    ...tail,
    {
      id: `${s.id}-v50`,
      type: "text",
      x: COL.p50,
      y: y + 6,
      w: COL.w,
      h: 20,
      label: ms(s.p50),
      tone: RAG_TONE.infra,
      quiet: true,
      step: step50,
    },
    {
      id: `${s.id}-v95`,
      type: "text",
      x: COL.p95,
      y: y + 6,
      w: COL.w,
      h: 20,
      label: ms(s.p95),
      tone: RAG_TONE.infra,
      quiet: true,
      step: 3,
    },
  ];
});

// The totals, on the same axis, under a rule.
const T = { top: rowY(L.stages.length) + 34 } as const;
const totY = (i: number) => T.top + i * (ROW.h + 18);
const beforeW = msx(L.beforeModelP50);
const modelW = msx(L.ttftP50) - beforeW;

const totals: LayoutShape[] = [
  {
    id: "rule",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [20, T.top - 18],
      [860, T.top - 18],
    ],
    dashed: true,
    step: 2,
  },
  // p50 to the first token: the stages before the model, then the model.
  {
    id: "p50-name",
    type: "text",
    x: 20,
    y: totY(0) + 6,
    w: 170,
    h: 20,
    label: "To first token, p50",
    tone: RAG_TONE.infra,
    step: 2,
  },
  {
    id: "p50-before",
    type: "cell",
    x: AX.x,
    y: totY(0),
    w: beforeW,
    h: ROW.h,
    label: ms(L.beforeModelP50),
    tone: RAG_TONE.infra,
    fill: "soft",
    step: 2,
  },
  {
    id: "p50-model",
    type: "cell",
    x: AX.x + beforeW,
    y: totY(0),
    w: modelW,
    h: ROW.h,
    label: `model ${modelShare}`,
    tone: RAG_TONE.answer,
    fill: "pastel",
    highlight: true,
    step: 2,
  },
  {
    id: "p50-v",
    type: "text",
    x: COL.p50,
    y: totY(0) + 6,
    w: COL.w,
    h: 20,
    label: ms(L.ttftP50),
    tone: RAG_TONE.infra,
    quiet: true,
    step: 2,
  },
  // p95 with independent tails.
  {
    id: "ind-name",
    type: "text",
    x: 20,
    y: totY(1) + 6,
    w: 170,
    h: 20,
    label: "p95, independent tails",
    tone: RAG_TONE.infra,
    quiet: true,
    step: 4,
  },
  {
    id: "ind-bar",
    type: "cell",
    x: AX.x,
    y: totY(1),
    w: msx(L.ttftP95),
    h: ROW.h,
    label: `${ms(L.ttftP50)} + ${ms(tailSum)}`,
    tone: RAG_TONE.answer,
    fill: "soft",
    step: 4,
  },
  {
    id: "ind-v",
    type: "text",
    x: COL.p95,
    y: totY(1) + 6,
    w: COL.w,
    h: 20,
    label: ms(L.ttftP95),
    tone: RAG_TONE.infra,
    quiet: true,
    step: 4,
  },
  // p95 as the sum of stage p95s: an upper bound.
  {
    id: "sum-name",
    type: "text",
    x: 20,
    y: totY(2) + 6,
    w: 170,
    h: 20,
    label: "Sum of stage p95s",
    tone: RAG_TONE.infra,
    quiet: true,
    step: 4,
  },
  {
    id: "sum-bar",
    type: "cell",
    x: AX.x,
    y: totY(2),
    w: msx(L.ttftP95Sum),
    h: ROW.h,
    label: "upper bound: every stage slow at once",
    tone: RAG_TONE.infra,
    fill: "soft",
    step: 4,
  },
  {
    id: "sum-v",
    type: "text",
    x: COL.p95,
    y: totY(2) + 6,
    w: COL.w,
    h: 20,
    label: ms(L.ttftP95Sum),
    tone: RAG_TONE.infra,
    quiet: true,
    step: 4,
  },
];

const noteLabel = `Independent tails add as the square root of the sum of their squares: ${ms(tailSum)}, and the model's ${ms(firstToken.p95 - firstToken.p50)} tail is most of it.`;
const note: LayoutShape = {
  id: "note",
  type: "text",
  x: 20,
  y: totY(3) + 2,
  w: Math.min(840, textW(noteLabel)),
  h: 20,
  label: noteLabel,
  tone: RAG_TONE.infra,
  step: 4,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "The latency budget of one searched question",
  width: 880,
  height: totY(3) + 34,
  steps: [
    { title: `Six stages before the model: ${ms(L.beforeModelP50)} at the median` },
    { title: `The first token takes ${ms(firstToken.p50)}: ${modelShare} of ${ms(L.ttftP50)}` },
    { title: "Each stage's p95: the model's tail is the longest" },
    { title: `p95 to the first token: ${ms(L.ttftP95)} with independent tails, ${ms(L.ttftP95Sum)} at most` },
  ],
  shapes: [...header, ...stageRows, ...totals, note],
};

export default spec;
