import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_COST, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Page rag-production-stack, "Architecture": three reference stacks side by side, one row per layer, real product
// names in each cell. Each step adds one stack: 1 a prototype on a laptop (the help centre: 3,600 chunks, 22 MB of
// vectors; presets/rag.ts CORPUS) · 2 managed production (hosted APIs and a managed vector database, billed by use) ·
// 3 self-hosted at the archive's scale (64M chunks, 4 shards × 3 replicas = 12 index nodes, SCALE_INDEX; reranker
// GPUs from SCALE_COST.rerankGpus = 3, sized on ms-marco-MiniLM-L6-v2's 1,800 docs a second on a V100).
//
// The names are examples that fit together, not recommendations. Each was checked at its own documentation or
// repository on 2 December 2026 (NOTES.md). Product facts behind the cells: Chroma runs in-process with a persistent
// client; FAISS is a library; Pinecone serves full-text and vector search from one index; LlamaParse is a cloud
// parsing service (run-llama/llama-parse-py); Cohere Rerank and Voyage rerank are hosted; BGE-M3 and
// bge-reranker-v2-m3 are open models; vLLM serves open-weights models behind an OpenAI-compatible API; Langfuse and
// Phoenix trace with OpenTelemetry.
//
// Logos: a cell that names a product with a logo in assets/logos/tech shows the first such product's logo (LlamaParse
// has none of its own, so the managed parse cell shows Unstructured's). None for Pinecone, whose brand terms forbid its
// logo below 24 px (figures scale below that), nor for Phoenix, whose terms ask for clear space a tile cannot give.
//
// Geometry: a 130-wide layer column at x 10, three 228-wide columns from x 148 (gap 8). Header at y 14 (h 50), rows
// from y 72, 44 tall with 6 between. Colour follows RAG_TONE by layer (four tones plus neutral): parsing blue, the
// embedding model pink, the stores violet, the LLM green; framework, reranker, observability and the "fits" row
// neutral.

const TITLE_W = 130;
const COL_W = 228;
const GAP = 8;
const colX = (i: number) => 10 + TITLE_W + GAP + i * (COL_W + GAP);
const ROW_H = 44;
const rowY = (i: number) => 72 + i * (ROW_H + 6);

const STACKS = [
  { id: "proto", label: "Prototype on a laptop", sub: `help centre: ${fmt(CORPUS.chunks)} chunks` },
  { id: "managed", label: "Managed production", sub: "hosted APIs, billed by use" },
  { id: "self", label: "Self-hosted at scale", sub: `archive: ${SCALE_CORPUS.chunks / 1e6}M chunks` },
] as const;

/** Per layer, the logo id (assets/logos/tech) shown in each stack's cell, or undefined for none. */
type Logos = [string | undefined, string | undefined, string | undefined];

const LAYERS: { id: string; title: string; tone: LayoutTone; cells: [string, string, string]; logos?: Logos }[] = [
  {
    id: "parse",
    title: "Parse",
    tone: RAG_TONE.text,
    cells: [
      "The framework's\nfile readers",
      "LlamaParse or the\nUnstructured platform",
      "Docling and Tika,\nOCR only for scans",
    ],
    logos: [undefined, "ai/unstructured", undefined],
  },
  {
    id: "framework",
    title: "Framework",
    tone: RAG_TONE.infra,
    cells: ["LlamaIndex or\nLangChain", "LangChain or\nLlamaIndex", "Haystack or\nLlamaIndex"],
    logos: ["ai/llamaindex", "oss/langchain", "oss/haystack"],
  },
  {
    id: "embed",
    title: "Embedding",
    tone: RAG_TONE.embedding,
    cells: [
      "nomic-embed-text via\nSentence Transformers",
      "Hosted API: OpenAI,\nCohere or Voyage",
      "BGE-M3 on your GPUs",
    ],
    logos: [undefined, "ai/openai", "ai/baai"],
  },
  {
    id: "vector",
    title: "Vector search",
    tone: RAG_TONE.store,
    cells: [
      "Chroma or FAISS,\nin the process",
      "Pinecone, or a cloud's\nmanaged search",
      `Qdrant or Milvus,\n${SCALE_INDEX.shards} shards × ${SCALE_INDEX.replicas} replicas`,
    ],
    logos: [undefined, undefined, "oss/qdrant"],
  },
  {
    id: "keyword",
    title: "Keyword",
    tone: RAG_TONE.store,
    cells: ["None: vector only", "Full-text in the\nsame index", "OpenSearch or\nElasticsearch"],
    logos: [undefined, undefined, "oss/opensearch"],
  },
  {
    id: "record",
    title: "System of record",
    tone: RAG_TONE.store,
    cells: ["Files in a folder", "Your existing\ndatabase", "PostgreSQL"],
    logos: [undefined, undefined, "oss/postgresql"],
  },
  {
    id: "rerank",
    title: "Reranker",
    tone: RAG_TONE.infra,
    cells: ["None", "Cohere Rerank or\nVoyage rerank", `ms-marco-MiniLM\non ${SCALE_COST.rerankGpus} GPUs`],
    logos: [undefined, "ai/cohere", undefined],
  },
  {
    id: "llm",
    title: "LLM",
    tone: RAG_TONE.answer,
    cells: ["A hosted model API", "A hosted model API,\nbehind a gateway", "Open-weights model\nserved by vLLM"],
    logos: [undefined, undefined, "ai/vllm"],
  },
  {
    id: "observe",
    title: "Observe",
    tone: RAG_TONE.infra,
    cells: ["A notebook of\ntest questions", "LangSmith or\nLangfuse Cloud", "Langfuse or Phoenix\nwith OpenTelemetry"],
    logos: [undefined, "ai/langsmith", "ai/langfuse"],
  },
];

const header: LayoutShape[] = STACKS.map((s, i) => ({
  id: `h-${s.id}`,
  type: "box",
  x: colX(i),
  y: 14,
  w: COL_W,
  h: 50,
  label: s.label,
  sub: s.sub,
  tone: RAG_TONE.infra,
  fill: "pastel",
  step: i + 1,
}));

const titles: LayoutShape[] = LAYERS.map((l, r) => ({
  id: `t-${l.id}`,
  type: "text",
  x: 10,
  y: rowY(r),
  w: TITLE_W,
  h: ROW_H,
  label: l.title,
  tone: RAG_TONE.infra,
  step: 1,
}));

const cells: LayoutShape[] = LAYERS.flatMap((l, r) =>
  l.cells.map((c, i): LayoutShape => ({
    id: `c-${l.id}-${STACKS[i].id}`,
    type: "box",
    x: colX(i),
    y: rowY(r),
    w: COL_W,
    h: ROW_H,
    label: c,
    ...(l.logos?.[i] ? { icon: `logo:${l.logos[i]}` } : {}),
    tone: l.tone,
    quiet: true,
    step: i + 1,
  }))
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "Three reference RAG stacks",
  width: 860,
  height: rowY(LAYERS.length - 1) + ROW_H + 14,
  shapes: [...header, ...titles, ...cells],
  steps: [
    { title: `Prototype: one process on a laptop, ${fmt(CORPUS.chunks)} chunks` },
    { title: "Managed production: every layer is a hosted service, billed by use" },
    {
      title: `Self-hosted at the archive: ${SCALE_CORPUS.chunks / 1e6}M chunks on ${SCALE_INDEX.nodes} index nodes and your own GPUs`,
    },
  ],
};

export default spec;
