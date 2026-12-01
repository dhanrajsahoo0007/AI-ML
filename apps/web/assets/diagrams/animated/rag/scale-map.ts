import type { DiagramSpec } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_FUNNEL, SCALE_INDEX, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The RAG-at-scale hero (page rag-at-scale): the help-centre prototype grows into the system that serves Brightpost's
// document archive (presets/rag-scale.ts: 10M documents, 64M chunks, 1M users). The five prototype boxes (documents,
// embed, vector index, LLM, user) never move; each step adds one group of three systems and names the failure that
// forces it.
//
// Four steps: 1 the prototype (1,200 documents, exact search, one machine) · 2 ingestion: parse, chunk by structure,
// enrich (7.2M scanned pages need OCR; SCALE_CORPUS.scannedPages) · 3 storage and retrieval: relational store for
// filters and permissions, keyword index, reranker; the vector index is now approximate and sharded (exact search over
// 262.1 GB takes 26 s; SCALE_INDEX.exactScanSeconds) · 4 routing and safety: router, answer check with human
// approval, red teaming and evaluation (57.9 questions a second at peak; SCALE_TRAFFIC.peakPerSecond).
// The nine systems are the nine boxes steps 2 to 4 add; the vector index belongs to the hybrid-search system with
// the keyword index.
//
// Working (all from the presets): 1,200 → 10,000,000 documents; 3,600 → 64,000,000 vectors; 4 shards × 3 replicas;
// the filter keeps 2% = 1,280,000 chunks; hybrid search returns 100; the reranker keeps 5; 30% of messages skip
// retrieval.
//
// Layout: five columns at x 90 | 265 | 440 | 615 | 790 (175 apart, cards 160 wide, 15 between). Rows: 100
// (ingestion), 262 (storage and retrieval), 420 (routing and safety). Corridors: y 181 (embed → index) between the
// first two zones, y 345 (low confidence: search again) between the last two, y 490 (the answer back to the user) inside the last
// zone. Prototype edges that a later group replaces end with `until`.
//
// Colour: the hero pipeline's four tones plus neutral. Documents and ingestion blue, the embedding model pink, every
// store violet (the keyword index too: it is one of the "other stores" here, which keeps the figure at four tones),
// the LLM green; the user, the reranker and the routing-and-safety systems neutral. Prototype boxes are paper cards;
// systems added for scale are pastel. The vector index is the accent.
// No external facts in this figure.

const X = [90, 265, 440, 615, 790] as const;
const ROW = { ingest: 100, store: 262, route: 420 } as const;
const W = 160;

const spec: DiagramSpec = {
  title: "RAG at scale: the prototype and the nine systems it grows",
  width: 880,
  height: 530,
  steps: [
    { title: `The prototype: ${fmt(CORPUS.articles)} documents, exact search on one machine` },
    { title: `Ingestion: one parser cannot read ${(SCALE_CORPUS.scannedPages / 1e6).toFixed(1)}M scanned pages` },
    {
      title: `Retrieval: exact search takes ${Math.round(SCALE_INDEX.exactScanSeconds)} s, similarity alone is not enough`,
    },
    { title: `Routing and safety: ${SCALE_TRAFFIC.peakPerSecond.toFixed(1)} questions a second, every answer checked` },
  ],
  zones: [
    { id: "ingest", title: "Ingestion", tone: RAG_TONE.infra, x: 6, y: 44, w: 868, h: 112 },
    { id: "store", title: "Storage and retrieval", tone: RAG_TONE.infra, x: 6, y: 205, w: 868, h: 116 },
    { id: "route", title: "Routing and safety", tone: RAG_TONE.infra, x: 6, y: 365, w: 868, h: 150 },
  ],
  nodes: [
    // The prototype (step 1)
    {
      id: "docs",
      label: "Documents",
      sub: `${fmt(CORPUS.articles)} → ${SCALE_CORPUS.docs / 1e6}M docs`,
      icon: "folder",
      tone: RAG_TONE.text,
      x: X[0],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "embed",
      label: "Embed",
      sub: "one model, batch",
      icon: "embedder",
      tone: RAG_TONE.embedding,
      x: X[4],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "vector",
      label: "Vector index",
      sub: `${fmt(CORPUS.chunks)} → ${SCALE_CORPUS.chunks / 1e6}M`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      x: X[3],
      y: ROW.store,
      w: W,
    },
    {
      id: "user",
      label: "User",
      sub: `up to ${SCALE_TRAFFIC.users / 1e6}M users`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[0],
      y: ROW.route,
      w: W,
    },
    {
      id: "llm",
      label: "LLM",
      sub: "cites its sources",
      icon: "model",
      tone: RAG_TONE.answer,
      x: X[4],
      y: ROW.route,
      w: W,
    },

    // Step 2: ingestion
    {
      id: "parse",
      label: "Parse",
      sub: "OCR only for scans",
      icon: "file",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 2,
      x: X[1],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "chunk",
      label: "Chunk",
      sub: `by structure, ${SCALE_CORPUS.chunks / 1e6}M`,
      icon: "chunk",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 2,
      x: X[2],
      y: ROW.ingest,
      w: W,
    },
    {
      id: "enrich",
      label: "Enrich",
      sub: "metadata, tags",
      icon: "sparkles",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 2,
      x: X[3],
      y: ROW.ingest,
      w: W,
    },

    // Step 3: storage and retrieval
    {
      id: "sql",
      label: "Relational DB",
      sub: `filters: keeps ${SCALE_FUNNEL.filterShare * 100}%`,
      icon: "database",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: ROW.store,
      w: W,
    },
    {
      id: "keyword",
      label: "Keyword index",
      sub: "exact tokens",
      icon: "hash",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 3,
      x: X[2],
      y: ROW.store,
      w: W,
    },
    {
      id: "rerank",
      label: "Reranker",
      sub: `${SCALE_FUNNEL.candidates} → ${SCALE_FUNNEL.keep}`,
      icon: "reranker",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 3,
      x: X[4],
      y: ROW.store,
      w: W,
    },

    // Step 4: routing and safety
    {
      id: "router",
      label: "Router",
      sub: `${SCALE_TRAFFIC.skipRetrievalShare * 100}% skip search`,
      icon: "router",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 4,
      x: X[1],
      y: ROW.route,
      w: W,
    },
    {
      id: "evals",
      label: "Evaluation",
      sub: "red team, metrics",
      icon: "meter",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 4,
      x: X[2],
      y: ROW.route,
      w: W,
    },
    {
      id: "check",
      label: "Check",
      sub: "retry, ask a human",
      icon: "approval",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 4,
      x: X[3],
      y: ROW.route,
      w: W,
    },
  ],
  edges: [
    // Step 1: the prototype. Its shortcuts end when a group replaces them.
    { from: "docs", to: "embed", label: "split + embed", packet: true, until: 1 },
    {
      from: "embed",
      to: "vector",
      packet: true,
      delay: 0.6,
      via: [
        [X[4], 181],
        [X[3], 181],
      ],
    },
    { from: "user", to: "llm", label: "question", packet: true, until: 3, labelAt: 0.3 },
    { from: "vector", to: "llm", label: `top ${TOP_K}`, packet: true, delay: 1.2, until: 2 },
    {
      from: "llm",
      to: "user",
      label: "answer",
      dashed: true,
      until: 3,
      via: [
        [X[4], 490],
        [X[0], 490],
      ],
    },

    // Step 2: ingestion replaces "split + embed".
    { from: "docs", to: "parse", packet: true, step: 2 },
    { from: "parse", to: "chunk", packet: true, delay: 0.6, step: 2 },
    { from: "chunk", to: "enrich", packet: true, delay: 1.2, step: 2 },
    { from: "enrich", to: "embed", packet: true, delay: 1.8, step: 2 },

    // Step 3: the retrieval funnel. Filter in the relational store, hybrid search, rerank.
    {
      from: "user",
      to: "sql",
      packet: true,
      step: 3,
      until: 3,
      via: [
        [215, 405],
        [215, 300],
      ],
    },
    { from: "sql", to: "keyword", packet: true, delay: 0.6, step: 3 },
    { from: "keyword", to: "vector", packet: true, delay: 1.2, step: 3 },
    { from: "vector", to: "rerank", packet: true, delay: 1.8, step: 3 },
    { from: "rerank", to: "llm", label: `top ${SCALE_FUNNEL.keep}`, packet: true, delay: 2.4, step: 3 },

    // Step 4: route first, check last, measure everything.
    { from: "user", to: "router", packet: true, step: 4 },
    { from: "router", to: "sql", label: "needs search", labelAt: 0.3, packet: true, delay: 0.6, step: 4 },
    { from: "llm", to: "check", packet: true, delay: 3, step: 4 },
    {
      from: "check",
      to: "user",
      label: "answer",
      dashed: true,
      step: 4,
      via: [
        [X[3], 490],
        [X[0], 490],
      ],
    },
    {
      from: "check",
      to: "sql",
      label: "low confidence: search again",
      dashed: true,
      step: 4,
      via: [
        [X[3], 345],
        [X[1] + 50, 345],
        [X[1] + 50, 300],
      ],
    },
    { from: "check", to: "evals", dashed: true, step: 4 },
  ],
};

export default spec;
