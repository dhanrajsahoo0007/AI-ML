import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, PROMPT, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_INDEX, SCALE_LATENCY } from "@/components/diagrams/presets/rag-scale";
import { FONTS, measureText } from "@/components/diagrams/text-width";

// One bad answer as a trace (page rag-production-operations, "Technical mechanics"): one trace id, one span per stage
// on a millisecond axis, and the attributes that show why the answer was weak. Span times are the p50s of
// SCALE_LATENCY in presets/rag-scale.ts laid end to end:
//   router 0-5 · cache 5-10 · embed 10-30 · search 30-70 · rerank 70-190 · prompt 190-192 · model 192-1,692
//   (first token at 592 ms, the whole answer rag.ts LATENCY_MS.fullAnswer 1,500 ms) · check 1,692-2,092.
// The story (illustrative): a user who may read little; the permission filter leaves 3 chunks, fewer than k = 5, so
// the reranker sees 3, its top score is low, the prompt holds 3 × 400 = 1,200 context tokens (200 + 1,200 + 15 =
// 1,415 prompt tokens) and the answer check finds the draft weakly supported. The cause is four spans before the
// symptom.
// Local constants (illustrative): CHECK_MS = 400 (the check's latency used on agentic-rag), SURVIVORS = 3,
// TOP_SCORE = 0.41, GROUNDED = 0.38, prompt version v17, index version v42.
//
// Attribute names: gen_ai.* are from the OpenTelemetry GenAI semantic conventions (status Development; checked
// 2026-12-02 at github.com/open-telemetry/semantic-conventions-genai: gen_ai.operation.name, gen_ai.usage.input_tokens,
// gen_ai.usage.output_tokens, gen_ai.request.model (prompt version and retrieval top-k shown as app.* attributes),
// gen_ai.response.time_to_first_chunk). app.* are this application's own attributes: the conventions define none for
// filter survivors, reranker scores, cache hits or index versions.
//
// Geometry: span names in a 170-wide column at x 20; bars on an axis from x 196, 0 to 2,200 ms = 396 units
// (0.18 a millisecond), at least 6 units wide; attributes as two-line text in a 266-wide column at x 600. Rows 30 tall,
// 10 apart. Tones (four plus neutral): search teal, rerank lime, the model green, failure red; the rest neutral.
// The search span, where the cause sits, is the one highlight.

const CHECK_MS = 400;
const SURVIVORS = 3;
const TOP_SCORE = 0.41;
const GROUNDED = 0.38;

const L = SCALE_LATENCY;
const p50 = (id: string) => L.stages.find((s) => s.id === id)!.p50;
const AX = { x: 196, w: 396, ms: 2_200 } as const;
const tx = (ms: number) => Math.round(AX.x + (AX.w * ms) / AX.ms);
const ROW = { h: 30, gap: 10, top: 74 } as const;
const rowY = (i: number) => ROW.top + i * (ROW.h + ROW.gap);
const ATTR = { x: 600, w: 266 } as const;
const promptTokens = PROMPT.instructionTokens + SURVIVORS * CORPUS.chunkTokens + PROMPT.questionTokens; // 1,415
const answerEnd = L.beforeModelP50 + 1_500; // 1,692: rag.ts LATENCY_MS.fullAnswer after the 192 ms before the model
const total = answerEnd + CHECK_MS; // 2,092

interface Span {
  id: string;
  name: string;
  start: number;
  ms: number;
  attrs: string;
  tone: LayoutTone;
  bad?: boolean;
}

let t = 0;
const next = (id: string) => {
  const s = t;
  t += p50(id);
  return { start: s, ms: p50(id) };
};
const SPANS: Span[] = [
  {
    id: "root",
    name: "rag.question",
    start: 0,
    ms: total,
    attrs: "trace id, user scope hash,\napp.index.version = v42",
    tone: RAG_TONE.infra,
  },
  { id: "router", name: "router", ...next("router"), attrs: "app.route = search", tone: RAG_TONE.infra },
  { id: "cache", name: "cache lookup", ...next("cache"), attrs: "app.cache.hit = false", tone: RAG_TONE.infra },
  {
    id: "embed",
    name: "embeddings",
    ...next("embed"),
    attrs: "gen_ai.operation.name = embeddings\ngen_ai.usage.input_tokens = 15",
    tone: RAG_TONE.infra,
  },
  {
    id: "search",
    name: "filter + search",
    ...next("search"),
    attrs: `app.filter.survivors = ${SURVIVORS} (k = 5)\napp.shards = ${SCALE_INDEX.shards} of ${SCALE_INDEX.shards}`,
    tone: RAG_TONE.keyword,
    bad: true,
  },
  {
    id: "rerank",
    name: "rerank",
    ...next("rerank"),
    attrs: `app.rerank.in = ${SURVIVORS}, out = ${SURVIVORS}\napp.rerank.top_score = ${TOP_SCORE}`,
    tone: RAG_TONE.rank,
    bad: true,
  },
  {
    id: "prompt",
    name: "build prompt",
    ...next("prompt"),
    attrs: `app.prompt_version = v17\napp.context_tokens = ${fmt(SURVIVORS * CORPUS.chunkTokens)}`,
    tone: RAG_TONE.infra,
  },
  {
    id: "model",
    name: "chat mid-model",
    start: L.beforeModelP50,
    ms: answerEnd - L.beforeModelP50,
    attrs: `gen_ai.usage.input_tokens = ${fmt(promptTokens)}\ngen_ai.usage.output_tokens = ${SCALE_COST.answerTokens}`,
    tone: RAG_TONE.answer,
  },
  {
    id: "check",
    name: "answer check",
    start: answerEnd,
    ms: CHECK_MS,
    attrs: `app.check.grounded = ${GROUNDED}\nweak: answer held, query retried`,
    tone: RAG_TONE.failure,
    bad: true,
  },
];

const textW = (label: string) =>
  Math.max(...label.split("\n").map((l) => Math.ceil(measureText(l, FONTS.shapeText)))) + 8;

const ticks: LayoutShape[] = [0, 500, 1_000, 1_500, 2_000].flatMap((ms): LayoutShape[] => [
  {
    id: `tick${ms}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [tx(ms), 48],
      [tx(ms), 56],
    ],
  },
  {
    id: `tick${ms}-l`,
    type: "text",
    x: tx(ms) - 32,
    y: 26,
    w: 64,
    h: 20,
    label: `${fmt(ms)} ms`,
    tone: RAG_TONE.infra,
    quiet: true,
  },
]);

const firstTokenX = tx(L.ttftP50);
const marker: LayoutShape[] = [
  {
    id: "ft",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [firstTokenX, ROW.top - 6],
      [firstTokenX, rowY(SPANS.length) - 4],
    ],
    dashed: true,
    tone: RAG_TONE.answer,
  },
  {
    id: "ft-l",
    type: "text",
    x: firstTokenX + 4,
    y: rowY(SPANS.length) - 4,
    w: 140,
    h: 20,
    label: `first token, ${fmt(L.ttftP50)} ms`,
    tone: RAG_TONE.answer,
  },
];

const rows: LayoutShape[] = SPANS.flatMap((s, i): LayoutShape[] => {
  const y = rowY(i);
  const w = Math.max(6, tx(s.start + s.ms) - tx(s.start));
  if (textW(s.attrs) > ATTR.w) throw new Error(`ops-trace: "${s.attrs}" is wider than the attribute column`);
  return [
    {
      id: `${s.id}-name`,
      type: "text",
      x: 20,
      y: y + 5,
      w: 170,
      h: 20,
      label: `${s.name} · ${fmt(s.ms)} ms`,
      tone: RAG_TONE.infra,
      quiet: true,
    },
    {
      id: `${s.id}-bar`,
      type: "cell",
      x: tx(s.start),
      y,
      w,
      h: ROW.h,
      tone: s.tone,
      fill: s.id === "root" ? "soft" : "pastel",
      highlight: s.id === "search" ? true : undefined,
    },
    {
      id: `${s.id}-attrs`,
      type: "text",
      x: ATTR.x,
      y: y - 4,
      w: ATTR.w,
      h: 38,
      label: s.attrs,
      tone: s.bad ? RAG_TONE.failure : RAG_TONE.infra,
      quiet: true,
    },
  ];
});

const noteY = rowY(SPANS.length) + 22;
const noteLabel =
  "The symptom is in the last span; the cause is the filter, four spans earlier. gen_ai.* names follow OpenTelemetry; app.* are our own.";
const note: LayoutShape = {
  id: "note",
  type: "text",
  x: 20,
  y: noteY,
  w: Math.min(846, textW(noteLabel)),
  h: 20,
  label: noteLabel,
  tone: RAG_TONE.infra,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "One weak answer as a trace",
  width: 880,
  height: noteY + 30,
  shapes: [...ticks, ...marker, ...rows, note],
};

export default spec;
