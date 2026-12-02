import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";
import { PROMPT, RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST } from "@/components/diagrams/presets/rag-scale";

// The checker ladder (page rag-faithfulness-and-groundedness, "Architecture"): six ways to check that an answer is
// supported by its chunks, from the cheapest to the dearest, priced at the archive's judged sample of
// SCALE_COST.judgedPerDay = 10,000 answers a day, with what each catches and misses. Log-scale bars, one decade per
// 50 px from 0.1 to 10,000 USD a day.
// Working (constants marked LOCAL are illustrative and defined here, not in the preset):
// - String and number overlap: a regular expression on the CPU, microseconds an answer: about 0.
// - NLI model: 4 claims × TOP_K 5 chunks = 20 claim-chunk pairs an answer; LOCAL 0.05 CPU-seconds a pair = 1.0 s an
//   answer; 10,000 × 1.0 s = 10,000 CPU-seconds = 2.78 core-hours × LOCAL 0.05 USD a core-hour = 0.14 USD a day.
// - Trained detector (HHEM-2.1-Open): "about 1.5 seconds for a 2k-token input on a modern x86 CPU" (model card; the
//   prompt's 2,215 tokens are close to 2k); 10,000 × 1.5 s = 4.17 core-hours × 0.05 = 0.21 USD a day.
// - Small-model judge: the judge call of SCALE_COST (prompt 2,215 + answer 300 = 2,515 tokens in, 150 out) at the small
//   model's 0.10 and 0.50 USD a million: 0.00025 + 0.000075 = 0.00033 USD an answer, 3.27 USD a day.
// - Mid-size judge: SCALE_COST.judgePerDay = 65.3 USD a day, 0.0065 USD an answer (2.00 and 10.00 USD a million).
// - People: LOCAL 2 minutes an answer at LOCAL 30 USD an hour = 1.00 USD an answer, 10,000 USD a day: more than the
//   whole day's serving bill, SCALE_COST.perDay = 6,349 USD (dashed line).
// Steps: none (one view).
// Geometry (880 wide): checker boxes x 16 (w 186); bars from x 214, 250 px for five decades; cost column x 474
// (w 104); catches and misses x 586 (w 284). Rows y 76 + 64 i (h 52).
// Tones: checkers and bars lime (scores), the serving-bill line neutral; no red (nothing breaks here).
// Facts: HHEM-2.1-Open model card (huggingface.co/vectara/hallucination_evaluation_model); NLI labels entailment,
// neutral, contradiction (cross-encoder/nli-deberta-v3-base model card); RAGTruth span-level agreement between
// annotators 78.8% (arXiv 2401.00396 v2). All checked 2026-12-02.

const N = SCALE_COST.judgedPerDay; // 10,000
const CPU_CORE_HOUR_USD = 0.05; // LOCAL, illustrative
const NLI_CPU_SECONDS_PER_PAIR = 0.05; // LOCAL, illustrative (a base-size NLI model, one 400-token chunk + a claim)
const CLAIMS_PER_ANSWER = 4; // the faith-claims example
const HHEM_CPU_SECONDS = 1.5; // model card, 2k-token input
const JUDGE_IN = PROMPT.total + SCALE_COST.answerTokens; // 2,515
const JUDGE_OUT = 150; // as in SCALE_COST.judgePerDay
const REVIEW_MINUTES = 2; // LOCAL, illustrative
const REVIEWER_USD_PER_HOUR = 30; // LOCAL, illustrative

const nliPairs = CLAIMS_PER_ANSWER * TOP_K; // 20
const perAnswer = {
  overlap: 0,
  nli: (nliPairs * NLI_CPU_SECONDS_PER_PAIR * CPU_CORE_HOUR_USD) / 3_600, // 0.0000139
  hhem: (HHEM_CPU_SECONDS * CPU_CORE_HOUR_USD) / 3_600, // 0.0000208
  small: (JUDGE_IN * PRICES.small.input + JUDGE_OUT * PRICES.small.output) / 1e6, // 0.000327
  mid: SCALE_COST.judgePerDay / N, // 0.00653
  people: (REVIEW_MINUTES / 60) * REVIEWER_USD_PER_HOUR, // 1.00
};

const RUNGS = [
  {
    id: "overlap",
    name: "String and number overlap",
    sub: "rules, on the CPU",
    catches: "Catches: a number, date or code\nthat no chunk contains",
    misses: "Misses: a wrong claim in new words",
  },
  {
    id: "nli",
    name: "NLI model",
    sub: `${nliPairs} claim-chunk pairs`,
    catches: "Catches: a claim one chunk entails,\nleaves neutral or contradicts",
    misses: "Misses: a claim that needs two chunks",
  },
  {
    id: "hhem",
    name: "Trained detector",
    sub: "HHEM-2.1-Open, on a CPU",
    catches: "Catches: unsupported text against\nthe whole context at once",
    misses: "Misses: which claim failed (one score)",
  },
  {
    id: "small",
    name: "Small-model judge",
    sub: "rubric, claim by claim",
    catches: "Catches: paraphrase, claims that\njoin two chunks",
    misses: "Misses: unknown until calibrated",
  },
  {
    id: "mid",
    name: "Mid-size judge",
    sub: "rubric, with reasons",
    catches: "Catches: most of the above,\nwith a reason for each verdict",
    misses: "Misses: its own hallucinated verdicts",
  },
  {
    id: "people",
    name: "People",
    sub: `${REVIEW_MINUTES} minutes an answer`,
    catches: "Catches: what the checkers miss;\nthey make the labels",
    misses: "Misses: scale; 79% span agreement",
  },
] as const;

const BAR = { x: 214, decade: 50, lo: 0.1, decades: 5 } as const;
const barEnd = (usdPerDay: number) => BAR.x + BAR.decade * Math.log10(usdPerDay / BAR.lo);
const rowY = (i: number) => 76 + i * 64;
const ROWS_END = rowY(RUNGS.length) - 12;
const money = (v: number) => (v >= 100 ? fmt(Math.round(v)) : v.toFixed(2));
const each = (v: number) => (v === 0 ? "about 0" : v >= 0.1 ? v.toFixed(2) : v.toPrecision(2));

const shapes: LayoutShape[] = [
  { id: "h-name", type: "text", x: 16, y: 18, w: 186, h: 22, label: "Checker", tone: RAG_TONE.infra },
  {
    id: "h-bar",
    type: "text",
    x: 214,
    y: 18,
    w: 364,
    h: 22,
    label: `USD a day at ${fmt(N)} answers (log scale)`,
    tone: RAG_TONE.infra,
  },
  {
    id: "h-what",
    type: "text",
    x: 586,
    y: 18,
    w: 284,
    h: 22,
    label: "What it catches and misses",
    tone: RAG_TONE.infra,
  },
];

for (let d = 0; d <= BAR.decades; d++) {
  const x = BAR.x + d * BAR.decade;
  shapes.push(
    {
      id: `grid${d}`,
      type: "path",
      x: 0,
      y: 0,
      points: [
        [x, 66],
        [x, ROWS_END],
      ],
      dashed: true,
      tone: RAG_TONE.infra,
      weight: 0.3,
    },
    {
      id: `tick${d}`,
      type: "text",
      x: x - 26,
      y: 44,
      w: 52,
      h: 18,
      label: fmt(BAR.lo * 10 ** d),
      tone: RAG_TONE.infra,
    }
  );
}

RUNGS.forEach((r, i) => {
  const y = rowY(i);
  const usdEach = perAnswer[r.id];
  const usdDay = usdEach * N;
  shapes.push({
    id: r.id,
    type: "box",
    x: 16,
    y,
    w: 186,
    h: 52,
    label: r.name,
    sub: r.sub,
    tone: RAG_TONE.rank,
    fill: "pastel",
  });
  if (usdDay > 0) {
    shapes.push({
      id: `${r.id}-bar`,
      type: "cell",
      x: BAR.x,
      y: y + 14,
      w: Math.max(6, Math.round(barEnd(usdDay) - BAR.x)),
      h: 24,
      tone: RAG_TONE.rank,
      fill: "pastel",
    });
  }
  shapes.push(
    {
      id: `${r.id}-usd`,
      type: "text",
      x: 474,
      y: y + 6,
      w: 104,
      h: 40,
      label: usdDay > 0 ? `${money(usdDay)} a day\n${each(usdEach)} each` : "about 0",
      tone: RAG_TONE.infra,
    },
    {
      id: `${r.id}-what`,
      type: "text",
      x: 586,
      y: y - 2,
      w: 284,
      h: 56,
      label: `${r.catches}\n${r.misses}`,
      tone: RAG_TONE.infra,
    }
  );
});

const billX = barEnd(SCALE_COST.perDay);
shapes.push(
  {
    id: "bill",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [billX, 66],
      [billX, ROWS_END + 8],
    ],
    dashed: true,
    tone: RAG_TONE.infra,
  },
  {
    id: "bill-label",
    type: "text",
    x: 120,
    y: ROWS_END + 12,
    w: 440,
    h: 20,
    label: `The whole day's serving bill: ${fmt(Math.round(SCALE_COST.perDay))} USD (dashed line)`,
    tone: RAG_TONE.infra,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "The checker ladder: cost against what it catches",
  width: 880,
  height: ROWS_END + 42,
  shapes,
};

export default spec;
