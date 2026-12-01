import type { DiagramSpec } from "@/components/diagrams/types";
import { ADVANCED, RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_FUNNEL } from "@/components/diagrams/presets/rag-scale";

// One engine or two (page hybrid-search-and-reranking, "Architecture"). Two ways to run hybrid search over the
// archive (presets/rag-scale.ts: 64M chunks). Top: a search engine for the keyword leg and a vector database for the
// vector leg, each fed its own copy of every chunk and each sent the permission filter in its own query syntax; the
// application fuses the two top-100 lists by rank (RRF, k = 60) and calls the reranker. Bottom: one engine holds
// both indexes, takes the filter once for both legs, fuses natively and reranks inside the engine or hands the
// shortlist to a reranker service.
//
// Steps: 1 two systems: two copies, two filters · 2 the application fuses and reranks · 3 one engine: one copy, one
// filter · 4 native fusion, the reranker inside or beside the engine. Nodes never move.
//
// Working (all from the presets): SCALE_CORPUS.chunks = 64,000,000 chunks written to each store; each leg returns
// SCALE_FUNNEL.candidates = 100; RRF k = ADVANCED.rrfK = 60; the reranker keeps SCALE_FUNNEL.keep = 5.
//
// Layout: columns x 85 | 320 | 555 | 785 (ingest cards 140 wide, the rest 160, so edge labels fit between). Zone A rows y 95 (keyword leg), 180 (ingest, filter,
// fusion, reranker), 265 (vector leg); the filter sits between the two legs as in hybrid-fusion.ts. Zone B: the
// filter at y 370 above the engine row at y 452.
// Colour (four tones plus neutral): ingest blue (chunks), the relational filter and the search engine teal (keyword
// index and metadata filters), the vector database and the one engine violet (stores), fusion and the reranker
// lime. The one engine is the accent.
//
// Facts checked 2026-12-01 (page text carries them; the figure names no product):
// - Elasticsearch `rrf` retriever: "Applies the specified boolean query filter to all of the specified
//   sub-retrievers" (elastic.co/docs/reference/elasticsearch/rest-apis/retrievers/rrf-retriever).
// - OpenSearch `hybrid` query `filter`: "A filter to apply to all the subqueries of the hybrid query"; results are
//   combined by a normalization or score ranker processor, or a `fusion` parameter
//   (docs.opensearch.org/latest/query-dsl/compound/hybrid/).

const X = [85, 320, 555, 785] as const;
const A = { top: 95, mid: 180, bottom: 265 } as const;
const B = { filter: 370, row: 452 } as const;
const W = 160;
const W_INGEST = 140;
const N = SCALE_FUNNEL.candidates;
const M = `${SCALE_CORPUS.chunks / 1e6}M`;

const spec: DiagramSpec = {
  title: "Hybrid search: two systems fused in the application, or one engine",
  width: 880,
  height: 500,
  steps: [
    { title: "Two systems: two copies of every chunk, two filters" },
    { title: `The application fuses the two top ${N} lists and calls the reranker` },
    { title: "One engine: one copy, one filter for both legs" },
    { title: "Fusion runs in the engine; the reranker inside it or beside it" },
  ],
  zones: [
    { id: "two", title: "Two systems, fused in the application", tone: RAG_TONE.infra, x: 6, y: 36, w: 868, h: 270 },
    { id: "one", title: "One engine runs both legs", tone: RAG_TONE.infra, x: 6, y: 322, w: 868, h: 170 },
  ],
  nodes: [
    // Zone A, step 1: two stores, two copies, two filters
    {
      id: "ingest-a",
      label: "Ingest",
      sub: `${M}, twice`,
      icon: "pipeline",
      tone: RAG_TONE.text,
      fill: "pastel",
      x: X[0],
      y: A.mid,
      w: W_INGEST,
    },
    {
      id: "engine-kw",
      label: "Search engine",
      sub: "BM25, own filter",
      icon: "search",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      x: X[1],
      y: A.top,
      w: W,
    },
    {
      id: "vector-db",
      label: "Vector DB",
      sub: "ANN, own filter",
      icon: "vector-index",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[1],
      y: A.bottom,
      w: W,
    },
    {
      id: "filter-a",
      label: "Relational DB",
      sub: "filter, 2 syntaxes",
      icon: "database",
      tone: RAG_TONE.keyword,
      fill: "soft",
      x: X[1],
      y: A.mid,
      w: W,
    },

    // Zone A, step 2: fusion and reranking in the application
    {
      id: "fuse-a",
      label: "App code",
      sub: `RRF, k = ${ADVANCED.rrfK}`,
      icon: "git-merge",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 2,
      x: X[2],
      y: A.mid,
      w: W,
    },
    {
      id: "rerank-a",
      label: "Reranker",
      sub: `service, ${N} → ${SCALE_FUNNEL.keep}`,
      icon: "reranker",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 2,
      x: X[3],
      y: A.mid,
      w: W,
    },

    // Zone B, step 3: one engine
    {
      id: "ingest-b",
      label: "Ingest",
      sub: `${M}, once`,
      icon: "pipeline",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 3,
      x: X[0],
      y: B.row,
      w: W_INGEST,
    },
    {
      id: "filter-b",
      label: "Relational DB",
      sub: "one filter",
      icon: "database",
      tone: RAG_TONE.keyword,
      fill: "soft",
      step: 3,
      x: X[1],
      y: B.filter,
      w: W,
    },
    {
      id: "engine",
      label: "One engine",
      sub: "BM25 + vectors",
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      step: 3,
      x: X[1],
      y: B.row,
      w: W,
    },

    // Zone B, step 4: native fusion, reranker inside or beside
    {
      id: "fuse-b",
      label: "Native fusion",
      sub: "by rank or score",
      icon: "git-merge",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 4,
      x: X[2],
      y: B.row,
      w: W,
    },
    {
      id: "rerank-b",
      label: "Reranker",
      sub: "inside or beside",
      icon: "reranker",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 4,
      x: X[3],
      y: B.row,
      w: W,
    },
  ],
  edges: [
    // Step 1: two copies, two filters
    { from: "ingest-a", to: "engine-kw", label: "copy 1", packet: true, labelAt: 0.7, via: [[X[0], A.top]] },
    { from: "ingest-a", to: "vector-db", label: "copy 2", packet: true, labelAt: 0.7, via: [[X[0], A.bottom]] },
    { from: "filter-a", to: "engine-kw", dashed: true },
    { from: "filter-a", to: "vector-db", dashed: true },

    // Step 2: the application fuses and reranks
    {
      from: "engine-kw",
      to: "fuse-a",
      label: `top ${N}`,
      packet: true,
      delay: 0.8,
      labelAt: 0.3,
      step: 2,
      via: [[X[2], A.top]],
    },
    {
      from: "vector-db",
      to: "fuse-a",
      label: `top ${N}`,
      packet: true,
      delay: 0.8,
      labelAt: 0.3,
      step: 2,
      via: [[X[2], A.bottom]],
    },
    { from: "fuse-a", to: "rerank-a", label: `top ${N}`, packet: true, delay: 1.6, step: 2 },

    // Step 3: one copy, one filter
    { from: "ingest-b", to: "engine", label: "one copy", packet: true, step: 3 },
    { from: "filter-b", to: "engine", dashed: true, step: 3 },

    // Step 4: native fusion, then rerank
    { from: "engine", to: "fuse-b", label: "2 lists", packet: true, delay: 0.8, step: 4 },
    { from: "fuse-b", to: "rerank-b", label: `top ${N}`, packet: true, delay: 1.6, step: 4 },
  ],
};

export default spec;
