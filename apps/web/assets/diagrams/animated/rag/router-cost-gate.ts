import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { ADVANCED, LATENCY_MS, PROMPT, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";

// The router as a cost gate (page query-understanding-and-rewriting, "Technical mechanics"). 100 messages reach the
// router; 30 skip retrieval (SCALE_TRAFFIC.skipRetrievalShare) and 70 retrieve. Each path's cost in time and tokens,
// the saving at peak, what the router itself costs, then the two misroutes.
// Steps: 1 the door and the router · 2 the skip path · 3 the retrieve path · 4 the saving at peak · 5 the router's
// own cost, classifier against LLM · 6 the two misroutes.
//
// ROUTER is local to this figure (illustrative; the coordinator may move it into presets/rag-scale.ts). Working:
// - classifierMs 5: a small classifier (or embedding-similarity router) on CPU, a few milliseconds, no tokens.
// - LLM router: 250 tokens of instructions with the label list and examples + 50 tokens of question and last turn
//   = 300 input tokens; 5 output tokens (one label). Its time is one short model call, LATENCY_MS.firstToken = 400 ms,
//   as single-shot-vs-agentic.ts takes for a call that writes a short tool call.
// - Misroutes per 100 messages: 2 false skips (needed retrieval, sent to skip), 3 false retrieves.
// Derived (all from presets):
// - One retrieval = embed 20 + search 15 + rerank 120 = 155 ms, PROMPT.contextTokens = 2,000 context tokens and
//   ADVANCED.candidates = 100 reranker pairs.
// - Peak 57.87 messages a second × 30% = 17.36 skipped a second: 17.4 retrievals, 1,736 reranker pairs and
//   34,722 context tokens a second saved; retrievals fall from 57.9 to 40.5 a second.
// - LLM router at peak: 57.87 × 305 = 17,650 tokens a second. A day: 1,000,000 × (300 × 0.10 + 5 × 0.50) / 1e6
//   = 32.5 USD at the small model's price (PRICES.small).
// - Skipped context a day: 300,000 × 2,000 = 600M tokens × 2.00 USD a million (PRICES.mid.input, if the answer model
//   is priced like the mid model) = 1,200 USD.
// - Break-even per message: 30% × 2,000 × 2.00 / 1e6 = 0.0012 USD; the LLM router costs 0.0000325 USD (37 times less).
//   In time it loses: +400 ms on every message against 30% × 155 = 46.5 ms saved on average.
// No external facts in this figure.
//
// Geometry (860 wide): door and router on the left between two rows; skip row y 30, retrieve row y 180; route boxes
// x 330, stage cells x 500..700, LLM boxes x 720. The saving (step 4) and the router cost (step 5) sit underneath.
// The misroute cells (step 6) sit under each row. Tones (four plus neutral): messages orange, retrieval violet, LLM
// green, the false skip red; the router is the neutral highlight.

const ROUTER = {
  classifierMs: 5,
  llmInputTokens: 300,
  llmOutputTokens: 5,
  llmMs: LATENCY_MS.firstToken,
  falseSkipPer100: 2,
  falseRetrievePer100: 3,
} as const;

const T = SCALE_TRAFFIC;
const skipOf100 = Math.round(T.skipRetrievalShare * 100); // 30
const retrieveOf100 = 100 - skipOf100; // 70
const retrievalMs = LATENCY_MS.embedQuery + LATENCY_MS.vectorSearch + LATENCY_MS.rerank100; // 155
const skippedPerSecond = T.peakPerSecond * T.skipRetrievalShare; // 17.36
const pairsSaved = skippedPerSecond * ADVANCED.candidates; // 1,736
const contextSaved = skippedPerSecond * PROMPT.contextTokens; // 34,722
const routerTokens = ROUTER.llmInputTokens + ROUTER.llmOutputTokens; // 305
const routerTokensPerSecond = T.peakPerSecond * routerTokens; // 17,650
const usd = (tokens: number, perMillion: number) => (tokens * perMillion) / 1e6;
const routerUsdPerMessage =
  usd(ROUTER.llmInputTokens, PRICES.small.input) + usd(ROUTER.llmOutputTokens, PRICES.small.output); // 0.0000325
const routerUsdPerDay = T.perDay * routerUsdPerMessage; // 32.5
const retrievalUsd = usd(PROMPT.contextTokens, PRICES.mid.input); // 0.004
const savedUsdPerDay = T.perDay * T.skipRetrievalShare * retrievalUsd; // 1,200
const breakEvenUsd = T.skipRetrievalShare * retrievalUsd; // 0.0012
const avgMsSaved = T.skipRetrievalShare * retrievalMs; // 46.5

const ROW = { skip: 30, retrieve: 180, h: 60 } as const;
const MID_Y = 105;

const box = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  sub: string,
  tone: LayoutShape["tone"],
  step: number,
  extra: Partial<LayoutShape> = {}
): LayoutShape => ({ id, type: "box", x, y, w, h: ROW.h, label, sub, tone, fill: "pastel", step, ...extra });

const stage = (id: string, x: number, w: number, label: string): LayoutShape => ({
  id,
  type: "cell",
  x,
  y: ROW.retrieve + 8,
  w,
  h: 44,
  label,
  tone: RAG_TONE.store,
  fill: "pastel",
  step: 3,
});

const arrow = (id: string, from: string, to: string, step: number): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  step,
});

const SAVE = { y: 360, w: 266, gap: 11 } as const;
const saveCell = (i: number, label: string, sub: string): LayoutShape => ({
  id: `save-${i}`,
  type: "cell",
  x: 20 + i * (SAVE.w + SAVE.gap),
  y: SAVE.y,
  w: SAVE.w,
  h: 50,
  label,
  sub,
  tone: RAG_TONE.store,
  fill: "soft",
  step: 4,
});

const COST_Y = 448;

const spec: LayoutSpec = {
  kind: "layout",
  title: "The router as a cost gate",
  width: 860,
  height: COST_Y + 112,
  steps: [
    { title: "100 messages reach the router before anything is searched" },
    { title: `${skipOf100} skip retrieval: no search, no context tokens` },
    { title: `${retrieveOf100} retrieve: ${retrievalMs} ms and ${fmt(PROMPT.contextTokens)} context tokens each` },
    {
      title: `At ${T.peakPerSecond.toFixed(1)} messages a second, skipping saves ${skippedPerSecond.toFixed(1)} retrievals a second`,
    },
    { title: "The router's own cost: a classifier or an LLM call on every message" },
    { title: "Two misroutes: a false skip the customer sees, a false retrieve nobody sees" },
  ],
  shapes: [
    // Step 1: the door and the router.
    box("door", 20, MID_Y, 120, "100 messages", "at the door", RAG_TONE.query, 1),
    box("router", 175, MID_Y, 120, "Router", "skip or retrieve?", RAG_TONE.infra, 1, { highlight: true, fill: "soft" }),
    arrow("a-door", "door", "router", 1),

    // Step 2: the skip path.
    box("skip", 330, ROW.skip, 150, `Skip: ${skipOf100} of 100`, "greetings, arithmetic", RAG_TONE.query, 2),
    {
      id: "skip-cost",
      type: "cell",
      x: 500,
      y: ROW.skip + 8,
      w: 200,
      h: 44,
      label: "No search: 0 ms",
      sub: "0 context tokens",
      tone: RAG_TONE.infra,
      step: 2,
    },
    box("llm-skip", 720, ROW.skip, 120, "LLM", "chat only", RAG_TONE.answer, 2),
    arrow("a-skip", "router", "skip", 2),
    arrow("a-skip-cost", "skip", "skip-cost", 2),
    arrow("a-skip-llm", "skip-cost", "llm-skip", 2),

    // Step 3: the retrieve path.
    box("retrieve", 330, ROW.retrieve, 150, `Retrieve: ${retrieveOf100} of 100`, "help questions", RAG_TONE.query, 3),
    stage("embed", 500, 62, `Embed\n${LATENCY_MS.embedQuery} ms`),
    stage("search", 566, 64, `Search\n${LATENCY_MS.vectorSearch} ms`),
    stage("rerank", 634, 66, `Rerank\n${LATENCY_MS.rerank100} ms`),
    box("llm-retrieve", 720, ROW.retrieve, 120, "LLM", `+${fmt(PROMPT.contextTokens)} tokens`, RAG_TONE.answer, 3),
    arrow("a-retrieve", "router", "retrieve", 3),
    arrow("a-embed", "retrieve", "embed", 3),
    arrow("a-rerank-llm", "rerank", "llm-retrieve", 3),
    {
      id: "retrieve-note",
      type: "text",
      x: 470,
      y: ROW.retrieve + ROW.h + 4,
      w: 260,
      h: 20,
      label: `${retrievalMs} ms, ${ADVANCED.candidates} reranker pairs a message`,
      tone: RAG_TONE.infra,
      step: 3,
    },

    // Step 4: the saving at peak.
    {
      id: "save-head",
      type: "text",
      x: 20,
      y: SAVE.y - 30,
      w: 820,
      h: 22,
      label: `At peak, ${T.peakPerSecond.toFixed(1)} messages a second × ${skipOf100}% skipped = ${skippedPerSecond.toFixed(1)} a second never touch the index. Saved:`,
      tone: RAG_TONE.infra,
      step: 4,
    },
    saveCell(
      0,
      `${skippedPerSecond.toFixed(1)} retrievals a second`,
      `${T.peakPerSecond.toFixed(1)} → ${T.retrievalPeakPerSecond.toFixed(1)} searches a second`
    ),
    saveCell(
      1,
      `${fmt(Math.round(pairsSaved))} reranker pairs a second`,
      `${ADVANCED.candidates} pairs for each skipped search`
    ),
    saveCell(2, `${fmt(Math.round(contextSaved))} tokens a second`, `${fmt(PROMPT.contextTokens)} context tokens each`),

    // Step 5: the router's own cost.
    {
      id: "cost-classifier",
      type: "cell",
      x: 20,
      y: COST_Y,
      w: 400,
      h: 50,
      label: `Small classifier: ${ROUTER.classifierMs} ms, 0 tokens`,
      sub: "on every message; pays for itself in time and money",
      tone: RAG_TONE.infra,
      step: 5,
    },
    {
      id: "cost-llm",
      type: "cell",
      x: 440,
      y: COST_Y,
      w: 400,
      h: 50,
      label: `LLM router: ${ROUTER.llmMs} ms, ${routerTokens} tokens`,
      sub: `${fmt(Math.round(routerTokensPerSecond))} tokens a second at peak, ${routerUsdPerDay.toFixed(1)} USD a day`,
      tone: RAG_TONE.answer,
      fill: "soft",
      step: 5,
    },
    {
      id: "cost-note",
      type: "text",
      x: 20,
      y: COST_Y + 60,
      w: 820,
      h: 40,
      label: `Break-even: ${skipOf100}% × ${retrievalUsd.toFixed(3)} USD of context = ${breakEvenUsd.toFixed(4)} USD a message. Skipping saves ${fmt(Math.round(savedUsdPerDay))} USD a day,\nbut the LLM router adds ${ROUTER.llmMs} ms to every message to save ${avgMsSaved.toFixed(1)} ms on average.`,
      tone: RAG_TONE.infra,
      step: 5,
    },

    // Step 6: the two misroutes.
    {
      id: "false-skip",
      type: "cell",
      x: 500,
      y: ROW.skip + ROW.h + 10,
      w: 340,
      h: 50,
      label: `${ROUTER.falseSkipPer100} false skips: answered with no evidence`,
      sub: "an ungrounded answer the customer sees",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 6,
    },
    {
      id: "false-retrieve",
      type: "cell",
      x: 500,
      y: ROW.retrieve + ROW.h + 32,
      w: 340,
      h: 50,
      label: `${ROUTER.falseRetrievePer100} false retrieves: a wasted search`,
      sub: `${retrievalMs} ms and ${fmt(PROMPT.contextTokens)} tokens each; nobody sees it`,
      tone: RAG_TONE.infra,
      step: 6,
    },
  ],
};

export default spec;
