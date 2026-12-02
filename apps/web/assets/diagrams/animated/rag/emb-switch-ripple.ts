import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ADVANCED, CORPUS, PROMPT, RAG_TONE, SEMCACHE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_QUESTIONS } from "@/components/diagrams/presets/rag-scale";

// Everything downstream of the vector space (page rag-scenario-embedding-model-change, "Technical mechanics: what else
// breaks"). A new embedding model changes every vector and the scale of every similarity score, so four groups of
// parts react differently: re-embed, re-tune thresholds, flush or rebuild, unchanged.
// Steps: 1 the space and what must be re-embedded · 2 thresholds tuned on model A's scores · 3 caches and samples keyed
// to the old vectors · 4 what does not change.
//
// Numbers, all from the presets:
// - Chunk vectors: SCALE_CORPUS.chunks 64M, embedTokens 25.6B.
// - Question vectors, if enrichment stores them: SCALE_QUESTIONS.extraVectors 192M more; at PROMPT.questionTokens 15
//   tokens each (the help centre's question length, illustrative for a generated question) 192M × 15 = 2.88B tokens.
// - Semantic cache thresholds: SEMCACHE.threshold 0.92 and strict 0.96, set on the old model's scores.
// - Fusion: RRF with ADVANCED.rrfK = 60 uses ranks only, so it survives; weights on raw scores do not.
// - Exact top 100 for 1,000 golden questions: 1,000 × SCALE_INDEX.exactScanSeconds 26.2 s = 7.3 hours.
// - Keyword postings: SCALE_INDEX.postingsGB 25.6 GB, untouched.
//
// Geometry: the space as one box at the top centre; four columns 195 wide at x 20 | 235 | 450 | 665, each under a
// header in its tone at y 106 that the arrow from the space points at; boxes 48 tall every 60 from y 140. Tones (three plus neutral): re-embed pink (embeddings), re-tune
// lime (scores), flush or rebuild violet (stores and caches), unchanged neutral. The space is the one highlight.
// No external facts in this figure.

const COL = { w: 195, xs: [20, 235, 450, 665] as const } as const;
const BOX = { h: 48, top: 140, pitch: 60 } as const;
const HEADER_Y = 106;

const questionTokensB = (SCALE_QUESTIONS.extraVectors * PROMPT.questionTokens) / 1e9; // 2.88
const parityHours = (1_000 * SCALE_INDEX.exactScanSeconds) / 3_600; // 7.3

const COLUMNS: {
  id: string;
  title: string;
  tone: LayoutTone;
  fill: "pastel" | "paper";
  step: number;
  items: [string, string][];
}[] = [
  {
    id: "embed",
    title: "Re-embed",
    tone: RAG_TONE.embedding,
    fill: "pastel",
    step: 1,
    items: [
      ["Chunk vectors", `${SCALE_CORPUS.chunks / 1e6}M, ${(SCALE_CORPUS.embedTokens / 1e9).toFixed(1)}B tokens`],
      ["Question vectors", `${SCALE_QUESTIONS.extraVectors / 1e6}M more, ${questionTokensB.toFixed(2)}B tokens`],
      ["Stored query vectors", "logs, clusters, tests"],
    ],
  },
  {
    id: "tune",
    title: "Re-tune thresholds",
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 2,
    items: [
      ["Semantic cache", `hit at ${SEMCACHE.threshold}, strict ${SEMCACHE.strict}`],
      ["Score fusion", `RRF (k = ${ADVANCED.rrfK}) survives, weights not`],
      ["Answer gate", "lowest score to answer"],
      ["Rerank gate, alerts", "score gaps, drift baseline"],
    ],
  },
  {
    id: "flush",
    title: "Flush or rebuild",
    tone: RAG_TONE.store,
    fill: "pastel",
    step: 3,
    items: [
      ["Embedding cache", "keyed by model version"],
      ["Retrieval cache", "keyed by index version"],
      ["Answer cache", "index version in the key"],
      ["Exact top-100 sets", `${parityHours.toFixed(1)} h to recompute`],
    ],
  },
  {
    id: "same",
    title: "Unchanged",
    tone: RAG_TONE.infra,
    fill: "paper",
    step: 4,
    items: [
      ["Keyword index", `${SCALE_INDEX.postingsGB.toFixed(1)} GB of postings`],
      ["Reranker", "reads text, not vectors"],
      ["LLM and prompts", `${CORPUS.chunkTokens}-token chunks as before`],
      ["Chunk text, ACLs", `${SCALE_CORPUS.chunks / 1e6}M rows in PostgreSQL`],
    ],
  },
];

const space: LayoutShape = {
  id: "space",
  type: "box",
  x: 290,
  y: 20,
  w: 300,
  h: 52,
  label: "Vector space: model A → model B",
  sub: "every vector and every score scale",
  tone: RAG_TONE.embedding,
  fill: "pastel",
  highlight: true,
  step: 1,
};

const boxes: LayoutShape[] = COLUMNS.flatMap((c, ci) =>
  c.items.map(([label, sub], i): LayoutShape => ({
    id: `${c.id}-${i}`,
    type: "box",
    x: COL.xs[ci],
    y: BOX.top + i * BOX.pitch,
    w: COL.w,
    h: BOX.h,
    label,
    sub,
    tone: c.tone,
    fill: c.fill,
    step: c.step,
  }))
);

// Each column has a header in its tone; the arrow from the space ends at the header, not at a box.
const headers: LayoutShape[] = COLUMNS.map((c, ci): LayoutShape => ({
  id: `${c.id}-h`,
  type: "text",
  x: COL.xs[ci],
  y: HEADER_Y,
  w: COL.w,
  h: 22,
  label: c.title,
  tone: c.tone,
  step: c.step,
}));

const arrows: LayoutShape[] = COLUMNS.map((c): LayoutShape => ({
  id: `${c.id}-a`,
  type: "arrow",
  x: 0,
  y: 0,
  from: "space",
  to: `${c.id}-h`,
  step: c.step,
}));

const maxItems = Math.max(...COLUMNS.map((c) => c.items.length));
const bottom = BOX.top + (maxItems - 1) * BOX.pitch + BOX.h;

const spec: LayoutSpec = {
  kind: "layout",
  title: "What depends on the vector space: re-embed, re-tune, flush, or leave alone",
  width: 880,
  height: bottom + 20,
  steps: [
    { title: `Re-embed: ${SCALE_CORPUS.chunks / 1e6}M chunk vectors, and question vectors if you store them` },
    { title: "Re-tune: every threshold set on model A's scores" },
    { title: "Flush or rebuild: caches and samples keyed to the old vectors" },
    { title: "Unchanged: text, keywords, the reranker and the LLM" },
  ],
  shapes: [space, ...headers, ...arrows, ...boxes],
};

export default spec;
