import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { ADVANCED, CORPUS, RAG_TONE, funnel, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_FUNNEL, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Retrieval as a funnel at 64M chunks (page rag-at-scale, "Core concepts"), from SCALE_FUNNEL in
// presets/rag-scale.ts. Working: 64,000,000 chunks → the hard filter in the relational store (what this user may
// read, the right department and date range) keeps 2% (illustrative) = 1,280,000 → hybrid search (keyword + vector,
// fused) returns the best 100 → the cross-encoder reranker reads those 100 and keeps 5. The reranker sees
// 100 ÷ 64,000,000 = 0.00016% of the corpus. On the help centre the same funnel is 3,600 → 100 → 5, with no filter
// stage worth drawing.
// Steps: 1 all chunks · 2 the filter · 3 hybrid search · 4 the reranker.
//
// Layout (860 wide): the funnel() builder on the left (stage width linear in the candidate count, so 1.28M, 100 and
// 5 all sit near the minimum width: the drop from 64M is the point), one note per stage on the right, the comparison
// line underneath, as in rerank-funnel.ts. Tones (four, no neutral fills): chunks blue, the filter teal (metadata
// filters), hybrid search violet (the indexes), the reranker lime.
// No external facts in this figure.

const STAGE = { y: 30, h: 50, gap: 30 } as const;
const stageY = (i: number) => STAGE.y + i * (STAGE.h + STAGE.gap);
const share = (SCALE_FUNNEL.candidates / SCALE_FUNNEL.chunks) * 100;

const note = (i: number, label: string): LayoutShape => ({
  id: `note-${i}`,
  type: "text",
  x: 560,
  y: stageY(i) + 5,
  w: 290,
  h: 40,
  label,
  tone: RAG_TONE.infra,
  step: i + 1,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: `Retrieval at ${SCALE_FUNNEL.chunks / 1e6}M chunks is a funnel`,
  width: 860,
  height: stageY(4) + 46,
  steps: [
    { title: `All ${fmt(SCALE_FUNNEL.chunks)} chunks are candidates` },
    { title: `The hard filter keeps ${SCALE_FUNNEL.filterShare * 100}%: ${fmt(SCALE_FUNNEL.afterFilter)}` },
    { title: `Hybrid search returns the best ${SCALE_FUNNEL.candidates}` },
    { title: `The reranker reads ${SCALE_FUNNEL.candidates} and keeps ${SCALE_FUNNEL.keep}` },
  ],
  shapes: [
    ...funnel(
      "f",
      280,
      STAGE.y,
      [
        {
          label: "All chunks",
          count: SCALE_FUNNEL.chunks,
          sub: `${fmt(SCALE_FUNNEL.chunks)} chunks`,
          tone: RAG_TONE.text,
          step: 1,
        },
        {
          label: "Hard filter",
          count: SCALE_FUNNEL.afterFilter,
          sub: `${fmt(SCALE_FUNNEL.afterFilter)} allowed`,
          tone: RAG_TONE.keyword,
          step: 2,
        },
        {
          label: "Hybrid search",
          count: SCALE_FUNNEL.candidates,
          sub: `top ${SCALE_FUNNEL.candidates}`,
          tone: RAG_TONE.store,
          step: 3,
        },
        { label: "Reranker", count: SCALE_FUNNEL.keep, sub: `top ${SCALE_FUNNEL.keep}`, tone: RAG_TONE.rank, step: 4 },
      ],
      { maxW: 500, minW: 200, h: STAGE.h, gap: STAGE.gap }
    ),
    note(
      0,
      `Made offline: ${SCALE_FUNNEL.chunks / 1e6}M vectors in\n${SCALE_INDEX.shards} shards, plus a keyword index`
    ),
    note(1, `Relational store: who may read it,\ndepartment, dates (${SCALE_FUNNEL.filterShare * 100}%, illustrative)`),
    note(2, `Keyword and vector search on the\nallowed chunks, fused by rank`),
    note(3, `A cross-encoder reads ${SCALE_FUNNEL.candidates} pairs;\n${SCALE_FUNNEL.keep} go into the prompt`),
    {
      id: "cost",
      type: "text",
      x: 20,
      y: stageY(4) + 2,
      w: 830,
      h: 40,
      label: `The reranker reads ${SCALE_FUNNEL.candidates} ÷ ${fmt(SCALE_FUNNEL.chunks)} = ${share.toFixed(5)}% of the chunks.\nOn the help centre the same funnel is ${fmt(CORPUS.chunks)} → ${ADVANCED.candidates} → ${ADVANCED.keep}.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
