import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_FUNNEL } from "@/components/diagrams/presets/rag-scale";

// Recall measured at every stage of the archive's retrieval funnel (page rag-retrieval-evaluation, "Technical
// mechanics"). Counts come from SCALE_FUNNEL (presets/rag-scale.ts): 64,000,000 chunks → the permission filter keeps
// 2% = 1,280,000 → keyword and vector legs each return their top 100 → fused top 100 → the reranker keeps 5.
// Steps: 1 the funnel · 2 baseline recall at each stage on the golden set · 3 a new embedding model lowers recall@5,
// and the final number alone cannot say why · 4 the same stages for the new model: only the vector leg and what follows
// it fell · 5 the reranker's own share is unchanged.
//
// Local constants (illustrative; not in a preset):
// - Golden set: 1,000 questions with labelled sections (RAG Evaluation sizes it for per-source reporting).
// - LEG_K = SCALE_FUNNEL.candidates = 100 from each leg (an assumption of this figure).
// - RECALL, mean recall over the golden set at each stage's own k, baseline → new embedding model:
//   filter 0.98 → 0.98 · keyword@100 0.71 → 0.71 · vector@100 0.78 → 0.66 · fused@100 0.86 → 0.78 · reranked@5
//   0.68 → 0.62. The first row is 1.00: every labelled chunk is in the corpus.
// Working: the reranker keeps recall@5 ÷ fused recall@100 of what reaches it: 0.68 ÷ 0.86 = 0.79 before and
// 0.62 ÷ 0.78 = 0.79 after, so the reranker did not change; the loss starts at the vector leg (0.78 → 0.66) while the
// keyword leg is flat. No external facts in this figure.
//
// Geometry: six stage rows on the left (250 wide), a baseline and a new-model recall cell per row, a note per row on the
// right. Tones: filter and keyword teal, vector pink, fusion and reranker lime, the broken stage red (the one
// highlight); the corpus row, recall cells and notes neutral.

const LEG_K = SCALE_FUNNEL.candidates;
const RECALL = {
  corpus: [1, 1],
  filter: [0.98, 0.98],
  keyword: [0.71, 0.71],
  vector: [0.78, 0.66],
  fused: [0.86, 0.78],
  reranked: [0.68, 0.62],
} as const;
const keepBefore = RECALL.reranked[0] / RECALL.fused[0]; // 0.79
const keepAfter = RECALL.reranked[1] / RECALL.fused[1]; // 0.79

const ROW = { y0: 56, h: 44, gap: 12 } as const;
const rowY = (i: number) => ROW.y0 + i * (ROW.h + ROW.gap);
const STAGE = { x: 30, w: 250 } as const;
const COL = { base: 330, cand: 460, w: 100, note: 580, noteW: 270 } as const;

const ROWS = [
  { id: "corpus", label: "All chunks", sub: fmt(SCALE_FUNNEL.chunks), tone: RAG_TONE.infra },
  { id: "filter", label: "Permission filter", sub: `${fmt(SCALE_FUNNEL.afterFilter)} allowed`, tone: RAG_TONE.keyword },
  { id: "keyword", label: "Keyword leg", sub: `top ${LEG_K}`, tone: RAG_TONE.keyword },
  { id: "vector", label: "Vector leg", sub: `top ${LEG_K}`, tone: RAG_TONE.embedding },
  { id: "fused", label: "Fused", sub: `top ${SCALE_FUNNEL.candidates}`, tone: RAG_TONE.rank },
  { id: "reranked", label: "Reranked", sub: `top ${SCALE_FUNNEL.keep}: the prompt`, tone: RAG_TONE.rank },
] as const;

const NOTES: Record<(typeof ROWS)[number]["id"], { label: string; step: number }> = {
  corpus: { label: "every labelled chunk exists", step: 2 },
  filter: { label: "wrong dates or departments: −0.02", step: 2 },
  keyword: { label: "unchanged: not the cause", step: 4 },
  vector: { label: "the drop starts here", step: 4 },
  fused: { label: "carries the vector leg's loss", step: 4 },
  reranked: { label: "the only number users feel", step: 3 },
};

const cell = (id: string, x: number, i: number, v: number, step: number, broken = false): LayoutShape => ({
  id,
  type: "cell",
  x,
  y: rowY(i) + 4,
  w: COL.w,
  h: ROW.h - 8,
  label: v.toFixed(2),
  tone: broken ? RAG_TONE.failure : RAG_TONE.infra,
  fill: broken ? "pastel" : "soft",
  highlight: broken ? true : undefined,
  step,
});

const stages: LayoutShape[] = ROWS.map((r, i) => ({
  id: r.id,
  type: "box",
  x: STAGE.x,
  y: rowY(i),
  w: STAGE.w,
  h: ROW.h,
  label: r.label,
  sub: r.sub,
  tone: r.tone,
  fill: r.id === "corpus" ? "soft" : "pastel",
  step: 1,
}));

const arrows: LayoutShape[] = [
  { id: "a-corpus-filter", type: "arrow", x: 0, y: 0, from: "corpus", to: "filter", step: 1 },
  { id: "a-filter-keyword", type: "arrow", x: 0, y: 0, from: "filter", to: "keyword", step: 1 },
  {
    id: "a-filter-vector",
    type: "arrow",
    x: 0,
    y: 0,
    from: "filter",
    to: "vector",
    via: [
      [STAGE.x - 14, rowY(1) + ROW.h / 2],
      [STAGE.x - 14, rowY(3) + ROW.h / 2],
    ],
    step: 1,
  },
  {
    id: "a-keyword-fused",
    type: "arrow",
    x: 0,
    y: 0,
    from: "keyword",
    to: "fused",
    via: [
      [STAGE.x + STAGE.w + 16, rowY(2) + ROW.h / 2],
      [STAGE.x + STAGE.w + 16, rowY(4) + ROW.h / 2],
    ],
    step: 1,
  },
  { id: "a-vector-fused", type: "arrow", x: 0, y: 0, from: "vector", to: "fused", step: 1 },
  { id: "a-fused-reranked", type: "arrow", x: 0, y: 0, from: "fused", to: "reranked", step: 1 },
];

const header = (id: string, x: number, w: number, label: string, step: number): LayoutShape => ({
  id,
  type: "text",
  x,
  y: 14,
  w,
  h: 36,
  label,
  tone: RAG_TONE.infra,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Recall at every stage of the funnel",
  width: 860,
  height: rowY(6) + 50,
  steps: [
    { title: `The funnel: ${fmt(SCALE_FUNNEL.chunks)} chunks to the ${SCALE_FUNNEL.keep} in the prompt` },
    { title: "Baseline: recall at each stage's own k, on 1,000 golden questions" },
    {
      title: `A new embedding model: recall@${SCALE_FUNNEL.keep} falls from ${RECALL.reranked[0]} to ${RECALL.reranked[1]}`,
    },
    { title: "Every stage for the new model: the vector leg fell, the keyword leg did not" },
    { title: `The reranker keeps ${keepBefore.toFixed(2)} of what reaches it, before and after` },
  ],
  shapes: [
    header("h-stage", STAGE.x, STAGE.w, "Stage and what it passes on", 1),
    header("h-base", COL.base - 10, COL.w + 20, "Recall,\nbaseline", 2),
    header("h-cand", COL.cand - 10, COL.w + 20, "Recall,\nnew model", 3),
    ...stages,
    ...arrows,
    ...ROWS.map((r, i) => cell(`b-${r.id}`, COL.base, i, RECALL[r.id][0], 2)),
    cell("c-reranked", COL.cand, 5, RECALL.reranked[1], 3),
    ...ROWS.slice(0, 5).map((r, i) => cell(`c-${r.id}`, COL.cand, i, RECALL[r.id][1], 4, r.id === "vector")),
    ...ROWS.map((r, i): LayoutShape => ({
      id: `n-${r.id}`,
      type: "text",
      x: COL.note,
      y: rowY(i) + 12,
      w: COL.noteW,
      h: 20,
      label: NOTES[r.id].label,
      tone: r.id === "vector" ? RAG_TONE.failure : RAG_TONE.infra,
      step: NOTES[r.id].step,
    })),
    {
      id: "keep",
      type: "text",
      x: 20,
      y: rowY(6) + 4,
      w: 830,
      h: 40,
      label: `Reranker's share: ${RECALL.reranked[0]} ÷ ${RECALL.fused[0]} = ${keepBefore.toFixed(2)} before, ${RECALL.reranked[1]} ÷ ${RECALL.fused[1]} = ${keepAfter.toFixed(2)} after: unchanged.\nRecall values are illustrative; counts are the archive's.`,
      tone: RAG_TONE.infra,
      step: 5,
    },
  ],
};

export default spec;
