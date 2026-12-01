import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE, TOP_K } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The RAG attack surface (page rag-security-and-red-teaming, "Core concepts"). Brightpost's archive pipeline
// (presets/rag-scale.ts: 10M documents, 64M chunks, 1M questions a day) with its entry points lit one at a time.
//
// Five steps: 1 the pipeline: sources → ingest → index → retrieve → LLM, the user's question into retrieval, the answer
// back through the cache, tools beside the LLM · 2 ingest: a planted document written into a source becomes model input
// · 3 retrieve: a user with limited access sends probing questions to learn what exists · 4 cache: an answer built for
// one user is reused for another · 5 act: the LLM calls a tool, and data leaves in a URL to an outside server.
//
// Layout (880 × 450): three rows. Row A y 70 (outside: the planted document, the outside server, tools), row B y 200
// (the pipeline, five columns 175 apart, cards 160 wide), row C y 360 (user, prober, cache). Corridors: y 262 (the
// question to retrieval), y 285 (probing questions), y 298 (the answer into the cache), y 420 (the answer back to the
// user). Tones: documents blue, stores violet, the LLM green, attackers and attack edges red, the rest neutral.
// Working: SCALE_CORPUS.docs = 10,000,000; SCALE_CORPUS.chunks = 64,000,000; SCALE_TRAFFIC.perDay = 1,000,000.
// No external facts in this figure.

const X = [90, 265, 440, 615, 790] as const;
const ROW = { out: 70, pipe: 200, user: 360 } as const;
const W = 160;

const spec: DiagramSpec = {
  title: "Where an attacker reaches a RAG system",
  width: 880,
  height: 450,
  steps: [
    {
      title: `The pipeline: ${SCALE_CORPUS.docs / 1e6}M documents in, ${SCALE_TRAFFIC.perDay / 1e6}M questions a day`,
    },
    { title: "Ingest: a planted document becomes input to the model" },
    { title: "Retrieve: crafted questions map what exists" },
    { title: "Cache: an answer built for one user reaches another" },
    { title: "Act: an answer calls a tool or carries data out in a URL" },
  ],
  zones: [],
  nodes: [
    {
      id: "sources",
      label: "Sources",
      sub: `${SCALE_CORPUS.docs / 1e6}M docs, 5 kinds`,
      icon: "folder",
      tone: RAG_TONE.text,
      x: X[0],
      y: ROW.pipe,
      w: W,
    },
    {
      id: "ingest",
      label: "Ingest",
      sub: "parse, chunk",
      icon: "file",
      tone: RAG_TONE.text,
      x: X[1],
      y: ROW.pipe,
      w: W,
    },
    {
      id: "index",
      label: "Index",
      sub: `${SCALE_CORPUS.chunks / 1e6}M chunks`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      x: X[2],
      y: ROW.pipe,
      w: W,
    },
    {
      id: "retrieve",
      label: "Retrieve",
      sub: "filter, rank",
      icon: "search",
      tone: RAG_TONE.infra,
      x: X[3],
      y: ROW.pipe,
      w: W,
    },
    {
      id: "llm",
      label: "LLM",
      sub: `reads the top ${TOP_K}`,
      icon: "model",
      tone: RAG_TONE.answer,
      x: X[4],
      y: ROW.pipe,
      w: W,
    },
    {
      id: "tools",
      label: "Tools",
      sub: "email, tickets",
      icon: "tool",
      tone: RAG_TONE.infra,
      x: X[4],
      y: ROW.out,
      w: W,
    },
    { id: "user", label: "User", sub: "signed in", icon: "users", tone: RAG_TONE.infra, x: X[0], y: ROW.user, w: W },
    {
      id: "cache",
      label: "Cache",
      sub: "answers, memory",
      icon: "cache",
      tone: RAG_TONE.store,
      x: X[3],
      y: ROW.user,
      w: W,
    },

    // Attackers, one per step
    {
      id: "planted",
      label: "Planted doc",
      sub: "outside author",
      icon: "file",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 2,
      x: X[0],
      y: ROW.out,
      w: W,
    },
    {
      id: "prober",
      label: "Prober",
      sub: "limited access",
      icon: "users",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: ROW.user,
      w: W,
    },
    {
      id: "outside",
      label: "Outside server",
      sub: "attacker's URL",
      icon: "globe",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 5,
      x: X[2],
      y: ROW.out,
      w: W,
    },
  ],
  edges: [
    // Step 1: the pipeline
    { from: "sources", to: "ingest", packet: true },
    { from: "ingest", to: "index", packet: true, delay: 0.6 },
    { from: "index", to: "retrieve", packet: true, delay: 1.2 },
    { from: "retrieve", to: "llm", packet: true, delay: 1.8 },
    {
      from: "user",
      to: "retrieve",
      label: "question",
      packet: true,
      labelAt: 0.35,
      via: [
        [X[0], 262],
        [580, 262],
      ],
    },
    {
      from: "llm",
      to: "cache",
      label: "answer",
      dashed: true,
      labelAt: 0.4,
      via: [
        [X[4], 298],
        [X[3], 298],
      ],
    },
    {
      from: "cache",
      to: "user",
      dashed: true,
      via: [
        [X[3], 420],
        [X[0], 420],
      ],
    },
    { from: "llm", to: "tools", label: "tool call", dashed: true },

    // Step 2: a document written to be retrieved
    { from: "planted", to: "sources", label: "writes into a source", tone: RAG_TONE.failure, packet: true, step: 2 },

    // Step 3: probing questions
    {
      from: "prober",
      to: "retrieve",
      label: "is there a file on X?",
      tone: RAG_TONE.failure,
      packet: true,
      step: 3,
      labelAt: 0.3,
      via: [
        [X[1], 285],
        [660, 285],
      ],
    },

    // Step 4: a cached answer crosses users
    { from: "cache", to: "prober", label: "staff answer, reused", tone: RAG_TONE.failure, packet: true, step: 4 },

    // Step 5: actions and links
    { from: "tools", to: "outside", label: "data in a URL", tone: RAG_TONE.failure, packet: true, step: 5 },
  ],
};

export default spec;
