import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import {
  SCALE_CORPUS,
  SCALE_COST,
  SCALE_FUNNEL,
  SCALE_INDEX,
  SCALE_TRAFFIC,
} from "@/components/diagrams/presets/rag-scale";

// The hero of page rag-production-stack: the production RAG pipeline as layers, each node labelled with its layer and
// two or three real products that fill it. Product names are examples, not a ranking; each was checked at its own
// documentation or repository on 2 December 2026 (plans/rag-at-scale/wave4/rag-production-stack/NOTES.md).
//
// Five steps, one group each: 1 ingest (sources, parse, chunk, embed) · 2 index (system of record first, then the
// keyword and vector indexes built from its change log, as on vector-search-at-scale) · 3 query (user, cache,
// retriever, reranker) · 4 answer (LLM, output guardrails, back to the user) · 5 operate (evaluation, tracing, red
// teaming).
//
// Numbers (all from presets/rag-scale.ts): 10,000,000 documents → 64,000,000 chunks (SCALE_CORPUS); 112.1 GB a
// replica on 4 shards × 3 replicas (SCALE_INDEX); 40.5 retrievals a second at peak (SCALE_TRAFFIC); 100 candidates →
// 5 (SCALE_FUNNEL); 1% of 1,000,000 questions a day judged = 10,000 (SCALE_COST.judgedPerDay).
//
// Layout: five bands, one per step, rows at y 100 | 235 | 365 | 490 | 615; columns at x 100 | 320 | 535 | 760. Cards
// 180 wide (chunk 200, keyword index 210, vector index 220, for their product names; the user at x 130, the cache
// 170 and the retriever 190 to make room). Short edges carry no label.
// Corridors: y 190 (system of record → keyword index, above the index row) and y 490 (the answer back to the user,
// along the answer row). Every edge is straight or routed through a corridor; none cross.
//
// Logos: a node that names a product with a logo in assets/logos/tech shows the first such product's logo in place of
// its role glyph (the label still names every product; the logo is an example, not a pick). No Pinecone logo: its
// brand terms forbid it below 24 px, and figures scale below that. No Phoenix logo: its terms ask for clear space a
// tile cannot give. Parse (Tika, Docling), the guardrails (NeMo Guardrails) and red teaming (garak, PyRIT) keep glyphs.
//
// Colour: four RAG_TONE roles plus neutral. Documents blue, the embedding model pink, every store violet (the keyword
// index and the cache too, as on scale-map), the LLM green; the user, retriever, reranker, guardrails and the operate
// band neutral. The vector index is the accent.

const COL = [100, 320, 535, 760] as const;
const ROW = { ingest: 100, index: 235, query: 365, answer: 490, operate: 615 } as const;
const W = 180;
/** The user sits right of the Answer band's title tab, so the answer can climb to it without crossing the tab. */
const USER_X = 130;

const spec: DiagramSpec = {
  title: "The production RAG stack, layer by layer",
  width: 880,
  height: 680,
  steps: [
    {
      title: `Ingest: ${SCALE_CORPUS.docs / 1e6}M documents parsed, chunked and embedded into ${SCALE_CORPUS.chunks / 1e6}M chunks`,
    },
    {
      title: `Index: a database of record, then ${SCALE_INDEX.memoryGB.toFixed(1)} GB of index a replica on ${SCALE_INDEX.nodes} nodes`,
    },
    {
      title: `Query: ${SCALE_TRAFFIC.retrievalPeakPerSecond.toFixed(1)} searches a second at peak, ${SCALE_FUNNEL.candidates} candidates reranked to ${SCALE_FUNNEL.keep}`,
    },
    { title: "Answer: one model call, checked before it reaches the user" },
    {
      title: `Operate: trace every stage, judge ${SCALE_COST.judgeSampleShare * 100}% (${SCALE_COST.judgedPerDay.toLocaleString("en-GB")} answers a day)`,
    },
  ],
  zones: [
    { id: "z-ingest", title: "Ingest", tone: RAG_TONE.infra, x: 6, y: 45, w: 868, h: 108 },
    { id: "z-index", title: "Index", tone: RAG_TONE.infra, x: 6, y: 168, w: 868, h: 120 },
    { id: "z-query", title: "Query", tone: RAG_TONE.infra, x: 6, y: 306, w: 868, h: 112 },
    { id: "z-answer", title: "Answer", tone: RAG_TONE.infra, x: 6, y: 434, w: 868, h: 108 },
    { id: "z-operate", title: "Operate", tone: RAG_TONE.infra, x: 6, y: 558, w: 868, h: 112 },
  ],
  nodes: [
    // Step 1: ingest
    {
      id: "sources",
      label: "Sources",
      sub: "Airbyte · Kafka",
      icon: "logo:oss/airbyte",
      tone: RAG_TONE.text,
      x: COL[0],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "parse",
      label: "Parse + OCR",
      sub: "Tika · Docling",
      icon: "file",
      tone: RAG_TONE.text,
      x: COL[1],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "chunk",
      label: "Chunk",
      sub: "LangChain · LlamaIndex",
      icon: "logo:oss/langchain",
      tone: RAG_TONE.text,
      x: COL[2],
      y: ROW.ingest,
      w: 200,
    },
    {
      id: "embed",
      label: "Embed",
      sub: "OpenAI · BGE-M3",
      icon: "logo:ai/openai",
      tone: RAG_TONE.embedding,
      x: COL[3],
      y: ROW.ingest,
      w: W,
    },

    // Step 2: index
    {
      id: "keyword",
      label: "Keyword index",
      sub: "Elasticsearch · OpenSearch",
      icon: "logo:oss/elasticsearch",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 2,
      x: 305,
      y: ROW.index,
      w: 210,
    },
    {
      id: "vector",
      label: "Vector database",
      sub: "Qdrant · Pinecone · pgvector",
      icon: "logo:oss/qdrant",
      tone: RAG_TONE.store,
      accent: true,
      step: 2,
      x: COL[2],
      y: ROW.index,
      w: 220,
    },
    {
      id: "sor",
      label: "System of record",
      sub: "PostgreSQL",
      icon: "logo:oss/postgresql",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 2,
      x: COL[3],
      y: ROW.index,
      w: W,
    },

    // Step 3: query
    {
      id: "user",
      label: "User",
      sub: `${SCALE_TRAFFIC.users / 1e6}M users`,
      icon: "users",
      tone: RAG_TONE.infra,
      step: 3,
      x: USER_X,
      y: ROW.query,
      w: W,
    },
    {
      id: "cache",
      label: "Cache",
      sub: "Redis · RedisVL",
      icon: "logo:oss/redis",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 3,
      x: 335,
      y: ROW.query,
      w: 170,
    },
    {
      id: "retriever",
      label: "Retriever",
      sub: "LlamaIndex · Haystack",
      icon: "logo:ai/llamaindex",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 3,
      x: COL[2],
      y: ROW.query,
      w: 190,
    },
    {
      id: "rerank",
      label: "Reranker",
      sub: "Cohere · BGE reranker",
      icon: "logo:ai/cohere",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 3,
      x: COL[3],
      y: ROW.query,
      w: W,
    },

    // Step 4: answer
    {
      id: "guard",
      label: "Guardrails",
      sub: "NeMo Guardrails",
      icon: "shield",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 4,
      x: COL[2],
      y: ROW.answer,
      w: W,
    },
    {
      id: "llm",
      label: "LLM",
      sub: "hosted API or vLLM",
      icon: "logo:ai/vllm",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 4,
      x: COL[3],
      y: ROW.answer,
      w: W,
    },

    // Step 5: operate
    {
      id: "evals",
      label: "Evaluate",
      sub: "Ragas · DeepEval",
      icon: "logo:ai/ragas",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 5,
      x: COL[1],
      y: ROW.operate,
      w: W,
    },
    {
      id: "trace",
      label: "Trace",
      sub: "Langfuse · Phoenix",
      icon: "logo:ai/langfuse",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 5,
      x: COL[2],
      y: ROW.operate,
      w: W,
    },
    {
      id: "redteam",
      label: "Red team",
      sub: "garak · PyRIT",
      icon: "radar",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 5,
      x: COL[3],
      y: ROW.operate,
      w: W,
    },
  ],
  edges: [
    // Step 1
    { from: "sources", to: "parse", packet: true },
    { from: "parse", to: "chunk", packet: true, delay: 0.6 },
    { from: "chunk", to: "embed", packet: true, delay: 1.2 },

    // Step 2: the database commits first; the indexes follow its change log.
    { from: "embed", to: "sor", label: "rows + vectors", packet: true, delay: 1.8, step: 2 },
    { from: "sor", to: "vector", packet: true, delay: 2.4, step: 2 },
    {
      from: "sor",
      to: "keyword",
      label: "change log",
      dashed: true,
      step: 2,
      via: [
        [COL[3], 190],
        [305, 190],
      ],
    },

    // Step 3: the question
    { from: "user", to: "cache", packet: true, step: 3 },
    { from: "cache", to: "retriever", packet: true, delay: 0.6, step: 3 },
    { from: "retriever", to: "vector", packet: true, delay: 1.2, step: 3 },
    { from: "retriever", to: "keyword", packet: true, delay: 1.2, step: 3 },
    { from: "retriever", to: "rerank", packet: true, delay: 1.8, step: 3 },

    // Step 4: the answer
    { from: "rerank", to: "llm", label: `top ${SCALE_FUNNEL.keep}`, packet: true, delay: 2.4, step: 4 },
    { from: "llm", to: "guard", packet: true, delay: 3, step: 4 },
    {
      from: "guard",
      to: "user",
      label: "answer",
      dashed: true,
      step: 4,
      via: [[USER_X, ROW.answer]],
    },

    // Step 5: operate
    { from: "guard", to: "trace", label: "spans", dashed: true, step: 5 },
    { from: "trace", to: "evals", dashed: true, step: 5 },
    { from: "redteam", to: "llm", label: "attacks", dashed: true, step: 5 },
  ],
};

export default spec;
