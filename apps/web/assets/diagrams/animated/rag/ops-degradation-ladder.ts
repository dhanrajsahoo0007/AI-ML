import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";
import { CORPUS, PROMPT, RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_LATENCY } from "@/components/diagrams/presets/rag-scale";
import { FONTS, measureText } from "@/components/diagrams/text-width";

// The degradation ladder (page rag-production-operations, "Technical mechanics"): what the archive's RAG path gives up,
// in order, when a stage is slow or a dependency is down. Each rung says what triggers it, what the user loses and
// what it saves. Numbers from presets/rag-scale.ts (SCALE_LATENCY, SCALE_COST) and rag.ts:
//   full service: 592 ms to the first token, 0.00846 USD a searched question
//   skip the reranker: saves its 120 ms p50 and 100 pairs a question (4,051 pairs a second at peak)
//   3 chunks instead of 5: 2 × 400 = 800 fewer prompt tokens × 2.00 USD a million = 0.0016 USD a question
//   the small model: 2,215 × 0.10 + 300 × 0.50 per million = 0.00037 USD instead of 0.00743
//   a cached answer: the 5 ms lookup instead of the 592 - 5 - 5 = 582 ms after it
//   search results without an answer: the 192 ms before the model, no model call
// Local constants (illustrative, for the coordinator to move into the preset): DEGRADED_CHUNKS = 3,
// RERANK_TIMEOUT_MS = 250 (a little above the reranker's 200 ms p95), RETRY_AFTER_S = 30.
// Steps: 1 full service · 2 cheaper retrieval and context (rungs 1-2) · 3 a smaller or second model (rung 3) ·
//        4 no new generation (rungs 4-5) · 5 refuse with a retry time, and what to shed first.
//
// Geometry: four columns: rung boxes 200 wide at x 20, then trigger, "the user loses" and "it saves" as text
// columns 180, 200 and 220 wide at x 236, 428 and 640. Rows 46 tall, 10 apart. Tones: full service green (the
// answer), the refusal red (it is the failure the ladder exists to delay), the rungs between neutral. No highlight.
// No external facts in this figure.

const DEGRADED_CHUNKS = 3;
const RERANK_TIMEOUT_MS = 250;
const RETRY_AFTER_S = 30;

const C = SCALE_COST;
const L = SCALE_LATENCY;
const rerank = L.stages.find((s) => s.id === "rerank")!;
const cache = L.stages.find((s) => s.id === "cache")!;
const savedTokens = (TOP_K - DEGRADED_CHUNKS) * CORPUS.chunkTokens; // 800
const savedUsd = (savedTokens * PRICES.mid.input) / 1e6; // 0.0016
const smallUsd = (PROMPT.total * PRICES.small.input + C.answerTokens * PRICES.small.output) / 1e6; // 0.00037
const afterCache = L.ttftP50 - L.stages[0].p50 - cache.p50; // 582: everything after the lookup

const COLS = {
  rung: { x: 20, w: 200 },
  trigger: { x: 236, w: 180 },
  loses: { x: 428, w: 200 },
  saves: { x: 640, w: 220 },
} as const;
const ROW = { h: 46, gap: 10, top: 56 } as const;
const rowY = (i: number) => ROW.top + i * (ROW.h + ROW.gap);
const ms = (v: number) => `${fmt(Math.round(v))} ms`;

interface Rung {
  name: string;
  trigger: string;
  loses: string;
  saves: string;
  step: number;
  tone: LayoutTone;
}

const RUNGS: Rung[] = [
  {
    name: "Full service",
    trigger: "Every stage\ninside its budget",
    loses: "Nothing",
    saves: `Baseline: ${ms(L.ttftP50)} to first\ntoken, ${C.searched.toFixed(5)} USD`,
    step: 1,
    tone: RAG_TONE.answer,
  },
  {
    name: "1  Skip the reranker",
    trigger: `Reranker over\n${ms(RERANK_TIMEOUT_MS)} or GPUs full`,
    loses: "Ranking: the fused\norder goes straight in",
    saves: `${ms(rerank.p50)} and ${fmt(Math.round(C.rerankPairsPerSecond))}\npairs a second at peak`,
    step: 2,
    tone: RAG_TONE.infra,
  },
  {
    name: `2  Send ${DEGRADED_CHUNKS} chunks, not ${TOP_K}`,
    trigger: "Input tokens near\nthe provider's limit",
    loses: "Recall on questions\nthat need many sources",
    saves: `${fmt(savedTokens)} prompt tokens,\n${savedUsd.toFixed(4)} USD a question`,
    step: 2,
    tone: RAG_TONE.infra,
  },
  {
    name: "3  Smaller or\nsecond model",
    trigger: "429s, errors or slow\nfirst tokens",
    loses: "Quality on the\nhardest questions",
    saves: `Small model: ${smallUsd.toFixed(5)}\ninstead of ${C.parts.answer.toFixed(5)} USD`,
    step: 3,
    tone: RAG_TONE.infra,
  },
  {
    name: "4  Cached answer,\nmarked as cached",
    trigger: "No model can\nanswer in time",
    loses: "Freshness; only questions\nasked before",
    saves: `A ${ms(cache.p50)} lookup instead of\nthe ${ms(afterCache)} after it`,
    step: 4,
    tone: RAG_TONE.infra,
  },
  {
    name: "5  Search results,\nno answer",
    trigger: "No model, no\ncached answer",
    loses: "The written answer:\nthe user reads sources",
    saves: `Every model call; results\nin ${ms(L.beforeModelP50)}`,
    step: 4,
    tone: RAG_TONE.infra,
  },
  {
    name: "6  Refuse with a\nretry time",
    trigger: "Search down too,\nor overload",
    loses: "Everything, for now",
    saves: `The system: retry-after\n${RETRY_AFTER_S} s, no retry storm`,
    step: 5,
    tone: RAG_TONE.failure,
  },
];

const textW = (label: string) =>
  Math.max(...label.split("\n").map((l) => Math.ceil(measureText(l, FONTS.shapeText)))) + 8;

const header: LayoutShape[] = (
  [
    ["h-rung", COLS.rung, "Rung"],
    ["h-trigger", COLS.trigger, "Trigger"],
    ["h-loses", COLS.loses, "The user loses"],
    ["h-saves", COLS.saves, "It saves"],
  ] as const
).map(([id, c, label]) => ({ id, type: "text", x: c.x, y: 24, w: c.w, h: 20, label, tone: RAG_TONE.infra, step: 1 }));

const rows: LayoutShape[] = RUNGS.flatMap((r, i): LayoutShape[] => {
  const y = rowY(i);
  const text = (id: string, c: { x: number; w: number }, label: string): LayoutShape => {
    if (textW(label) > c.w) throw new Error(`ops-degradation-ladder: "${label}" is wider than its ${c.w}-unit column`);
    return {
      id: `r${i}-${id}`,
      type: "text",
      x: c.x,
      y: y + 4,
      w: c.w,
      h: 38,
      label,
      tone: RAG_TONE.infra,
      quiet: true,
      step: r.step,
    };
  };
  return [
    {
      id: `r${i}`,
      type: "box",
      x: COLS.rung.x,
      y,
      w: COLS.rung.w,
      h: ROW.h,
      label: r.name,
      tone: r.tone,
      fill: "pastel",
      step: r.step,
    },
    text("trigger", COLS.trigger, r.trigger),
    text("loses", COLS.loses, r.loses),
    text("saves", COLS.saves, r.saves),
  ];
});

const arrow: LayoutShape = {
  id: "down",
  type: "path",
  x: 0,
  y: 0,
  points: [
    [10, rowY(0) + 6],
    [10, rowY(RUNGS.length - 1) + ROW.h - 6],
  ],
  head: true,
  step: 2,
};

const noteY = rowY(RUNGS.length) + 2;
const note: LayoutShape = {
  id: "shed",
  type: "text",
  x: 20,
  y: noteY,
  w: 840,
  h: 20,
  label:
    "Before any rung that users feel: shed low-priority work first (batch jobs, the judged sample, anonymous traffic).",
  tone: RAG_TONE.infra,
  step: 5,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "The degradation ladder: what to give up first",
  width: 880,
  height: noteY + 34,
  steps: [
    { title: `Full service: ${ms(L.ttftP50)} to the first token, ${C.searched.toFixed(5)} USD a question` },
    { title: "Cheaper retrieval and context: skip the reranker, send fewer chunks" },
    { title: "A smaller model, or a second provider" },
    { title: "No new generation: a marked cached answer, or search results alone" },
    { title: `Refuse with a retry time, and shed low-priority traffic before anyone feels it` },
  ],
  shapes: [...header, arrow, ...rows, note],
};

export default spec;
