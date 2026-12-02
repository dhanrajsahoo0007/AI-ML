import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";
import { PROMPT, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_INDEX, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";
import { FONTS, measureText } from "@/components/diagrams/text-width";

// What one searched question costs at the archive, then a day (page rag-production-operations, "Core concepts"), from
// SCALE_COST in presets/rag-scale.ts (illustrative volumes; prices from gcase-enterprise.ts PRICES). Working there:
//   answer: 2,215 prompt tokens × 2.00 + 300 answer tokens × 10.00 USD a million = 0.00443 + 0.00300 = 0.00743 USD
//   answer check (small model): (2,215 + 300) × 0.10 + 50 × 0.50 a million = 0.00028 USD
//   reranker: 3 GPUs × 2.50 × 24 = 180 USD a day ÷ 700,000 searched questions = 0.00026 USD
//   index: 12 nodes × 1.20 × 24 = 345.60 USD a day ÷ 700,000 = 0.00049 USD
//   total 0.00846 USD, the answer model 88%; a message that skips retrieval 0.00143 USD
//   a day: 700,000 × 0.00846 + 300,000 × 0.00143 = 5,920 + 429 = 6,349 USD; judging a 1% sample: 65 USD a day.
// Steps: 1 the answer model, split into prompt and answer tokens · 2 the other three parts · 3 the total and the
//        model's 88%, and a skipped message · 4 a day's bill.
//
// Geometry: names in a 180-wide column at x 20; bars from x 210, 520 units for 0.009 USD (a question) and, in the day
// section, 520 units for 6,500 USD; bars at least 6 units wide; values in a column at x 750. Rows 34 tall, 10 apart.
// Tones (three plus neutral): the model green, the reranker lime, the index violet, the check neutral. The model's
// share of the total is the one highlight. No external facts in this figure.

const C = SCALE_COST;
const AX = { x: 210, w: 520 } as const;
const PER_Q = 0.009;
const PER_DAY = 6_500;
const qx = (usd: number) => Math.max(6, Math.round((AX.w * usd) / PER_Q));
const dx = (usd: number) => Math.max(6, Math.round((AX.w * usd) / PER_DAY));
const ROW = { h: 34, gap: 10, top: 56 } as const;
const VAL = { x: 750, w: 110 } as const;
const usd5 = (v: number) => `${v.toFixed(5)} USD`;
const usd0 = (v: number) => `${fmt(Math.round(v))} USD`;

const promptUsd = (PROMPT.total * PRICES.mid.input) / 1e6; // 0.00443
const outputUsd = (C.answerTokens * PRICES.mid.output) / 1e6; // 0.00300
const share = `${Math.round(C.answerShare * 100)}%`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
// The skipped message's 100 answer tokens are SCALE_COST's skippedAnswerTokens (not exported from the preset).
const SKIPPED_ANSWER_TOKENS = 100;

let y = ROW.top;
const shapes: LayoutShape[] = [
  {
    id: "h-part",
    type: "text",
    x: 20,
    y: 24,
    w: 180,
    h: 20,
    label: "One searched question",
    tone: RAG_TONE.infra,
    step: 1,
  },
  { id: "h-val", type: "text", x: VAL.x, y: 24, w: VAL.w, h: 20, label: "USD", tone: RAG_TONE.infra, step: 1 },
];

const nameText = (id: string, label: string, step: number, quiet?: boolean): LayoutShape => ({
  id: `${id}-name`,
  type: "text",
  x: 20,
  y: y - 2,
  w: 180,
  h: 38,
  label,
  tone: RAG_TONE.infra,
  quiet,
  step,
});
const valText = (id: string, label: string, step: number): LayoutShape => ({
  id: `${id}-v`,
  type: "text",
  x: VAL.x,
  y: y + 7,
  w: VAL.w,
  h: 20,
  label,
  tone: RAG_TONE.infra,
  quiet: true,
  step,
});

// Step 1: the answer model, prompt tokens then answer tokens.
shapes.push(
  nameText("answer", `Answer model\n${fmt(PROMPT.total)} in, ${C.answerTokens} out`, 1),
  {
    id: "answer-in",
    type: "cell",
    x: AX.x,
    y,
    w: qx(promptUsd),
    h: ROW.h,
    label: `prompt ${promptUsd.toFixed(5)}`,
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 1,
  },
  {
    id: "answer-out",
    type: "cell",
    x: AX.x + qx(promptUsd),
    y,
    w: qx(C.parts.answer) - qx(promptUsd),
    h: ROW.h,
    label: `answer ${outputUsd.toFixed(5)}`,
    tone: RAG_TONE.answer,
    fill: "soft",
    step: 1,
  },
  valText("answer", usd5(C.parts.answer), 1)
);
y += ROW.h + ROW.gap;

// Step 2: the other three parts.
const OTHERS: { id: keyof typeof C.parts; name: string; tone: LayoutTone }[] = [
  { id: "check", name: "Answer check\nsmall model, every answer", tone: RAG_TONE.infra },
  { id: "rerank", name: `Reranker GPUs\n${C.rerankGpus} GPUs, ${usd0(C.rerankPerDay)} a day`, tone: RAG_TONE.rank },
  {
    id: "index",
    name: `Index nodes\n${SCALE_INDEX.nodes} nodes, ${C.indexPerDay.toFixed(2)} USD a day`,
    tone: RAG_TONE.store,
  },
];
for (const o of OTHERS) {
  shapes.push(
    nameText(o.id, o.name, 2),
    {
      id: `${o.id}-bar`,
      type: "cell",
      x: AX.x,
      y,
      w: qx(C.parts[o.id]),
      h: ROW.h,
      tone: o.tone,
      fill: "pastel",
      step: 2,
    },
    valText(o.id, usd5(C.parts[o.id]), 2)
  );
  y += ROW.h + ROW.gap;
}

// Step 3: the total as one stacked bar, and a message that skips retrieval.
const ruleY = y + 2;
shapes.push({
  id: "rule",
  type: "path",
  x: 0,
  y: 0,
  points: [
    [20, ruleY],
    [860, ruleY],
  ],
  dashed: true,
  step: 3,
});
y += 16;
const modelW = qx(C.parts.answer);
const restW = qx(C.searched) - modelW;
shapes.push(
  nameText("total", `Searched question\n${pct(1 - SCALE_TRAFFIC.skipRetrievalShare)} of messages`, 3),
  {
    id: "total-model",
    type: "cell",
    x: AX.x,
    y,
    w: modelW,
    h: ROW.h,
    label: `answer model ${share}`,
    tone: RAG_TONE.answer,
    fill: "pastel",
    highlight: true,
    step: 3,
  },
  {
    id: "total-rest",
    type: "cell",
    x: AX.x + modelW,
    y,
    w: restW,
    h: ROW.h,
    tone: RAG_TONE.infra,
    fill: "soft",
    quiet: true,
    step: 3,
  },
  valText("total", usd5(C.searched), 3)
);
y += ROW.h + ROW.gap;
shapes.push(
  nameText(
    "skip",
    `Skipped retrieval\n${pct(SCALE_TRAFFIC.skipRetrievalShare)}: ${PROMPT.instructionTokens + PROMPT.questionTokens} in, ${SKIPPED_ANSWER_TOKENS} out`,
    3,
    true
  ),
  {
    id: "skip-bar",
    type: "cell",
    x: AX.x,
    y,
    w: qx(C.skipped),
    h: ROW.h,
    tone: RAG_TONE.answer,
    fill: "soft",
    step: 3,
  },
  valText("skip", usd5(C.skipped), 3)
);
y += ROW.h + ROW.gap + 10;

// Step 4: a day, on its own axis.
const dayHead = `A day, ${fmt(SCALE_TRAFFIC.perDay)} messages (a new axis, in USD)`;
const dayHeadW = Math.ceil(measureText(dayHead, FONTS.shapeText)) + 12;
shapes.push({ id: "h-day", type: "text", x: 20, y, w: dayHeadW, h: 20, label: dayHead, tone: RAG_TONE.infra, step: 4 });
y += 32;
const searchedDay = C.searchedPerDay * C.searched;
const skippedDay = C.skippedPerDay * C.skipped;
shapes.push(
  nameText("day", `${fmt(C.searchedPerDay)} searched\n+ ${fmt(C.skippedPerDay)} skipped`, 4, true),
  {
    id: "day-searched",
    type: "cell",
    x: AX.x,
    y,
    w: dx(searchedDay),
    h: ROW.h,
    label: `searched ${usd0(searchedDay)}`,
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 4,
  },
  {
    id: "day-skipped",
    type: "cell",
    x: AX.x + dx(searchedDay),
    y,
    w: dx(searchedDay + skippedDay) - dx(searchedDay),
    h: ROW.h,
    tone: RAG_TONE.answer,
    fill: "soft",
    quiet: true,
    step: 4,
  },
  valText("day", usd0(C.perDay), 4)
);
y += ROW.h + ROW.gap;
shapes.push(
  nameText(
    "judge",
    `Judging a ${Math.round(C.judgeSampleShare * 100)}% sample\n${fmt(C.judgedPerDay)} answers`,
    4,
    true
  ),
  {
    id: "judge-bar",
    type: "cell",
    x: AX.x,
    y,
    w: dx(C.judgePerDay),
    h: ROW.h,
    tone: RAG_TONE.infra,
    fill: "pastel",
    quiet: true,
    step: 4,
  },
  valText("judge", usd0(C.judgePerDay), 4)
);
y += ROW.h + 14;

const spec: LayoutSpec = {
  kind: "layout",
  title: "What one searched question costs",
  width: 880,
  height: y,
  steps: [
    { title: `The answer model: ${usd5(C.parts.answer)} a searched question` },
    { title: "The check, the reranker GPUs and the index nodes: under a tenth together" },
    { title: `${usd5(C.searched)} a searched question, ${share} of it the answer model` },
    {
      title: `A day: ${usd0(C.perDay)}, plus ${usd0(C.judgePerDay)} to judge a ${Math.round(C.judgeSampleShare * 100)}% sample`,
    },
  ],
  shapes,
};

export default spec;
