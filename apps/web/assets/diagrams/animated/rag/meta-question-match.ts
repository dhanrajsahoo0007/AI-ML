import type { LayoutSpec } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Question-to-question matching (page metadata-extraction-and-enrichment, "Core concepts"): a user's question scores
// low against the chunk as written and high against a question an LLM wrote for that chunk at ingest. The generated
// question's vector points back to the chunk, so search returns the chunk. Similarities are ILLUSTRATIVE (no
// measurement): 0.58 against the clause, 0.84 against the generated question.
//
// Scale (step 4), local constants (not in the preset yet):
//   QUESTIONS_PER_CHUNK = 3. Help centre: 3,600 chunks → 3,600 × 4 = 14,400 vectors.
//   Archive: 64M chunks + 64M × 3 = 192M question vectors = 256M vectors, 4 times as many.
//   Memory per extra vector, as the preset sizes a chunk vector in RAM: INT8 1,024 B + HNSW links 128 B + the 200 B of
//   filter fields (a question vector must pass the same filters) = 1,352 B; 192M × 1,352 B = 259.6 GB.
//   One replica: 112.1 + 259.6 = 371.7 GB → ceil(371.7 ÷ 32) = 12 shards instead of 4.
//   The same questions as text in the keyword index instead: SCALE_ENRICH.outTokens (3.84B tokens of all enrichment
//   output) × 4 B × 30% (the preset's postings rule) = 4.6 GB, an upper bound for the questions alone.
// Steps: 1 the question against the chunk · 2 against a generated question · 3 the pointer back to the chunk · 4 scale.
//
// Geometry (860 × 400): the question at the top centre; the chunk (left) and the generated question (right) below;
// the pointer arrow between them; two text lines at the bottom. Tones (four plus neutral): question orange, chunk
// blue, generated question green (an LLM wrote it), similarity labels lime. The generated question is the highlight.
// Fact behind the method (checked 2026-12-01): doc2query (Nogueira et al., 2019, arXiv:1904.08375) predicts queries a
// document will be asked and expands it with them; LlamaIndex's QuestionsAnsweredExtractor writes
// questions_this_excerpt_can_answer.

const QUESTIONS_PER_CHUNK = 3;
const extraVectors = SCALE_CORPUS.chunks * QUESTIONS_PER_CHUNK; // 192M
const allVectors = SCALE_CORPUS.chunks + extraVectors; // 256M
const extraBytes = SCALE_INDEX.bytes.int8 + SCALE_INDEX.bytes.links + SCALE_INDEX.bytes.metadata; // 1,352
const extraGB = (extraVectors * extraBytes) / 1e9; // 259.6
const replicaGB = SCALE_INDEX.memoryGB + extraGB; // 371.7
const shards = Math.ceil(replicaGB / SCALE_INDEX.shardBudgetGB); // 12
const SIM = { chunk: 0.58, question: 0.84 } as const; // illustrative

const spec: LayoutSpec = {
  kind: "layout",
  title: "A question matches a question better than a clause",
  width: 860,
  height: 400,
  steps: [
    { title: `Against the chunk as written: cosine ${SIM.chunk} (illustrative)` },
    { title: `Against a question an LLM wrote for it at ingest: ${SIM.question}` },
    { title: "The question's vector points back to its chunk" },
    {
      title: `${QUESTIONS_PER_CHUNK} questions a chunk: ${allVectors / 1e6}M vectors, ${allVectors / SCALE_CORPUS.chunks} times as many`,
    },
  ],
  shapes: [
    {
      id: "q",
      type: "box",
      x: 280,
      y: 24,
      w: 300,
      h: 64,
      label: "Can we end the Acme\ncontract early?",
      sub: "a user's question",
      tone: RAG_TONE.query,
      fill: "pastel",
      step: 1,
    },
    {
      id: "chunk",
      type: "box",
      x: 20,
      y: 160,
      w: 330,
      h: 84,
      label: "Clause 14.2: either party may\nend this agreement on 90 days'\nwritten notice.",
      sub: "chunk 9 of 17, as written",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 1,
    },
    {
      id: "gen",
      type: "box",
      x: 510,
      y: 160,
      w: 330,
      h: 84,
      label: "How much notice do we need\nto terminate the contract?",
      sub: "written by an LLM at ingest",
      tone: RAG_TONE.answer,
      fill: "pastel",
      highlight: true,
      step: 2,
    },
    {
      id: "q-chunk",
      type: "arrow",
      x: 0,
      y: 0,
      from: "q",
      to: "chunk",
      label: `cosine ${SIM.chunk}`,
      tone: RAG_TONE.rank,
      dashed: true,
      step: 1,
    },
    {
      id: "q-gen",
      type: "arrow",
      x: 0,
      y: 0,
      from: "q",
      to: "gen",
      label: `cosine ${SIM.question}`,
      tone: RAG_TONE.rank,
      packet: true,
      step: 2,
    },
    {
      id: "gen-chunk",
      type: "arrow",
      x: 0,
      y: 0,
      from: "gen",
      to: "chunk",
      label: "points to chunk 9",
      tone: RAG_TONE.answer,
      step: 3,
    },
    {
      id: "returns",
      type: "text",
      x: 110,
      y: 262,
      w: 640,
      h: 20,
      label: "Search matches the generated question; the prompt gets the chunk, never the question.",
      tone: RAG_TONE.infra,
      step: 3,
    },
    {
      id: "scale",
      type: "text",
      x: 20,
      y: 306,
      w: 820,
      h: 64,
      label: `Help centre: ${fmt(CORPUS.chunks)} chunks → ${fmt(CORPUS.chunks * (1 + QUESTIONS_PER_CHUNK))} vectors. Archive: ${SCALE_CORPUS.chunks / 1e6}M + ${extraVectors / 1e6}M = ${allVectors / 1e6}M vectors.\n${extraVectors / 1e6}M × ${fmt(extraBytes)} B (INT8, links, filter fields) = ${extraGB.toFixed(1)} GB more RAM: ${shards} shards, not ${SCALE_INDEX.shards}.\nAs keyword-index text instead: at most ${((SCALE_ENRICH.outTokens * 4 * 0.3) / 1e9).toFixed(1)} GB.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
