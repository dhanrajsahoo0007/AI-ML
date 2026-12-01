import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH, SCALE_QUESTIONS } from "@/components/diagrams/presets/rag-scale";

// The hero of page metadata-extraction-and-enrichment: one chunk of the archive (presets/rag-scale.ts: 64M chunks)
// gets its metadata from three places, and each output lands in the store that uses it.
//
// Four steps: 1 free metadata: the source system's ids, dates and access lists go to the relational store; the chunk
// text goes to the keyword index and, embedded, to the vector index · 2 extracted: rules and small models read the
// chunk and add dates, parties, document type and language · 3 generated: a content-hash check sends only new or
// changed chunks to a small LLM in a batch job (SCALE_ENRICH.batchUsd = 2,560 USD for all 64M) · 4 where each
// output lands: the summary and quality flags in the relational store, keywords in the keyword index, 3 questions a
// chunk embedded as extra vectors that point at the chunk: 64M + 192M = 256M vectors (local constant, the working is
// in meta-question-match.ts).
//
// Layout: columns at x 95 | 290 | 480 | 590 | 795; rows at y 100 (source, extractors, relational store), 240 (chunk,
// hash check, LLM, keyword index), 380 (embedder, vector index). Corridors: y 36 is not used; y 165 (LLM up to the
// relational store) between rows A and B; y 310 (chunk text to the keyword index) between rows B and C; y 380 row C
// (chunk to the embedder). The step-1 shortcut source → relational store ends with `until: 1`; in step 2 the free
// fields travel with the chunk through the extractors.
//
// Colour: four tones plus neutral. The chunk blue, the LLM green, the embedder pink, every store violet (the keyword
// index too, as in scale-map.ts, to keep four tones); the source system, extractors and hash check neutral. The
// vector index is the accent. No external facts in this figure.

const QUESTIONS_PER_CHUNK = SCALE_QUESTIONS.perChunk;
const vectors = SCALE_QUESTIONS.vectors; // 256M
const X = [95, 290, 480, 590, 795] as const;
const ROW = { a: 100, b: 240, c: 380 } as const;
const W = 160;

const spec: DiagramSpec = {
  title: "Metadata extraction and enrichment: from one chunk to three stores",
  width: 880,
  height: 450,
  steps: [
    { title: `Free: the source already knows ids, dates and readers of all ${SCALE_CORPUS.chunks / 1e6}M chunks` },
    { title: "Extracted: rules and small models add dates, parties, type, language" },
    { title: `Generated: an LLM reads changed chunks only, ${fmt(SCALE_ENRICH.batchUsd)} USD as one batch` },
    {
      title: `Each output lands where it is used: ${QUESTIONS_PER_CHUNK} questions a chunk make ${vectors / 1e6}M vectors`,
    },
  ],
  zones: [
    { id: "enrich", title: "LLM enrichment", tone: RAG_TONE.infra, x: 200, y: 182, w: 370, h: 104 },
    { id: "stores", title: "Stores", tone: RAG_TONE.infra, x: 708, y: 44, w: 170, h: 384 },
  ],
  nodes: [
    {
      id: "src",
      label: "Source system",
      sub: "ids, dates, ACL",
      icon: "folder",
      tone: RAG_TONE.infra,
      x: X[0],
      y: ROW.a,
      w: W,
    },
    {
      id: "chunk",
      label: "Chunk",
      sub: `${SCALE_CORPUS.chunks / 1e6}M, 400 tokens`,
      icon: "chunk",
      tone: RAG_TONE.text,
      x: X[0],
      y: ROW.b,
      w: W,
    },
    {
      id: "embed",
      label: "Embed",
      sub: "chunks, questions",
      icon: "embedder",
      tone: RAG_TONE.embedding,
      x: X[3],
      y: ROW.c,
      w: W,
    },
    {
      id: "rel",
      label: "Relational DB",
      sub: "filterable fields",
      icon: "database",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[4],
      y: ROW.a,
      w: W,
    },
    {
      id: "kw",
      label: "Keyword index",
      sub: "text, keywords",
      icon: "search",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[4],
      y: ROW.b,
      w: W,
    },
    {
      id: "vec",
      label: "Vector index",
      sub: `${SCALE_CORPUS.chunks / 1e6}M → ${vectors / 1e6}M`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      x: X[4],
      y: ROW.c,
      w: W,
    },

    // Step 2: extraction
    {
      id: "extract",
      label: "Extractors",
      sub: "rules, small models",
      icon: "workers",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 2,
      x: X[1],
      y: ROW.a,
      w: 170,
    },

    // Step 3: generation
    {
      id: "hash",
      label: "Hash check",
      sub: "skip unchanged",
      icon: "hash",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: ROW.b,
      w: W,
    },
    {
      id: "llm",
      label: "LLM",
      sub: "small model, batch",
      icon: "model",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 3,
      x: X[2],
      y: ROW.b,
      w: W,
    },
  ],
  edges: [
    // Step 1: free metadata and the plain chunk.
    { from: "src", to: "rel", label: "free fields", packet: true, until: 1 },
    {
      from: "chunk",
      to: "kw",
      label: "chunk text",
      labelAt: 0.75,
      packet: true,
      delay: 0.6,
      via: [
        [140, 310],
        [X[4], 310],
      ],
    },
    {
      from: "chunk",
      to: "embed",
      packet: true,
      delay: 0.6,
      via: [[X[0], ROW.c]],
    },
    { from: "embed", to: "vec", packet: true, delay: 1.2 },

    // Step 2: extraction. The free fields travel with the chunk through the extractors.
    { from: "src", to: "extract", packet: true, step: 2 },
    { from: "chunk", to: "extract", packet: true, step: 2 },
    { from: "extract", to: "rel", label: "dates, parties, type", packet: true, delay: 0.6, step: 2 },

    // Step 3: the content-hash check, then the LLM.
    { from: "chunk", to: "hash", packet: true, step: 3 },
    { from: "hash", to: "llm", packet: true, delay: 0.6, step: 3 },

    // Step 4: each output lands in its store.
    {
      from: "llm",
      to: "rel",
      label: "summary, flags",
      packet: true,
      delay: 1.2,
      step: 4,
      via: [
        [X[2], 165],
        [X[4], 165],
      ],
    },
    { from: "llm", to: "kw", label: "keywords", packet: true, delay: 1.2, step: 4 },
    {
      from: "llm",
      to: "embed",
      label: `${QUESTIONS_PER_CHUNK} questions`,
      labelAt: 0.3,
      packet: true,
      delay: 1.2,
      step: 4,
    },
  ],
};

export default spec;
