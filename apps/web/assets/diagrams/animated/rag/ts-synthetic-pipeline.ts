import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH } from "@/components/diagrams/presets/rag-scale";

// Synthetic questions for the archive's test set, from seed chunks to admitted cases (page
// rag-test-sets-and-synthetic-data, "Architecture"). One row per stage: the stage, the cases left after it, and what it
// removed or added. Steps: 1 sample seed chunks per source · 2 generate single-hop and multi-hop questions with
// personas and styles · 3 filter in code · 4 deduplicate · 5 re-label relevance against the whole index · 6 people
// review a sample drawn for thin cells · 7 admit, tagged synthetic.
//
// Local constants (all ILLUSTRATIVE; none is in a preset):
// - SEEDS_PER_SOURCE = 400 chunks from each of the 5 sources = 2,000 seeds; 2,000 ÷ 64,000,000 = 0.003% of the archive.
//   The help centre can seed from all CORPUS.chunks = 3,600.
// - 1,400 seeds give one single-hop question each; 600 seeds form MULTI_HOP_PAIRS = 300 entity-linked pairs, one
//   question each: 1,400 + 300 = 1,700 candidates.
// - Code filters drop 210 (over 60% of the question's content words appear in the seed chunk), 80 (the reference
//   answer's key span appears in the question) and 50 (not self-contained): 1,700 − 340 = 1,360.
// - Near-duplicates (cosine similarity of question embeddings ≥ 0.95, against each other and the existing set): 110;
//   1,360 − 110 = 1,250.
// - Re-labelling against a pool of the whole index adds a second relevant chunk, from another document, to 390 of the
//   1,250 (31%).
// - REVIEW = 240 drawn for the thin cells; ACCEPTED = 202 (84%), above ACCEPT_BAR = 80%. Rejects: 14 ambiguous, 12 wrong
//   reference, 8 unrealistic, 4 answer leaked = 38 = 240 − 202. ADMIT = 200 of the 202.
// - Cost: generation reads about one chunk of input per seed, priced like one enrichment call (SCALE_ENRICH.listUsd ÷
//   SCALE_CORPUS.chunks = 5,120 ÷ 64M = 0.00008 USD: 500 tokens in, 60 out, small model): 2,000 × 0.00008 = 0.16 USD.
//   Review: 240 × REVIEW_MINUTES 2 ÷ 60 × REVIEWER_USD_PER_HOUR 30 = 240 USD (the same rates as faith-checkers).
// Facts: Ragas SingleHopSpecificQuerySynthesizer, MultiHopSpecificQuerySynthesizer ("a chunk cluster defined by
// entity overlap"), personas (Persona, persona_list) and QueryStyle (MISSPELLED, PERFECT_GRAMMAR, POOR_GRAMMAR,
// WEB_SEARCH_LIKE): docs.ragas.io and github.com/vibrantlabsai/ragas, checked 2026-12-02.
// Geometry (880 wide): stage boxes x 16 (w 236); count cells x 264 (w 116); notes x 392 (w 472). Rows y 56 + 64 i,
// h 50. Tones: seed chunks blue, the generator green (an LLM), code filters and dedupe teal, re-labelling violet (the
// index), people and admission neutral. One highlight: the people review.

const SEEDS_PER_SOURCE = 400;
const SOURCES = SCALE_CORPUS.sources.length; // 5
const SEEDS = SEEDS_PER_SOURCE * SOURCES; // 2,000
const MULTI_HOP_PAIRS = 300;
const SINGLE = SEEDS - 2 * MULTI_HOP_PAIRS; // 1,400
const CANDIDATES = SINGLE + MULTI_HOP_PAIRS; // 1,700
const DROPPED = { copied: 210, leaked: 80, unclear: 50 } as const;
const AFTER_FILTER = CANDIDATES - DROPPED.copied - DROPPED.leaked - DROPPED.unclear; // 1,360
const DUPES = 110;
const POOLED = AFTER_FILTER - DUPES; // 1,250
const GAINED = 390;
const REVIEW = 240;
const ACCEPTED = 202;
const ACCEPT_BAR = 0.8;
const ADMIT = 200;
const REVIEW_MINUTES = 2;
const REVIEWER_USD_PER_HOUR = 30;
const genUsd = SEEDS * (SCALE_ENRICH.listUsd / SCALE_CORPUS.chunks); // 0.16
const reviewUsd = ((REVIEW * REVIEW_MINUTES) / 60) * REVIEWER_USD_PER_HOUR; // 240
const pct = (v: number) => `${Math.round(v * 100)}%`;

const STAGES = [
  {
    id: "seed",
    label: "Sample seed chunks",
    sub: `${SEEDS_PER_SOURCE} per source × ${SOURCES} sources`,
    tone: RAG_TONE.text,
    count: `${fmt(SEEDS)} seeds`,
    note: `Help centre: all ${fmt(CORPUS.chunks)} chunks. Archive: ${fmt(SEEDS)} of ${fmt(SCALE_CORPUS.chunks)},\nso every source gets the same number, not its share of chunks.`,
  },
  {
    id: "gen",
    label: "Generate questions",
    sub: "a persona and a style each",
    tone: RAG_TONE.answer,
    count: `${fmt(CANDIDATES)} cases`,
    note: `${fmt(SINGLE)} single-hop from one chunk, ${MULTI_HOP_PAIRS} multi-hop from linked pairs.\nPersonas: CEO, intern, analyst. Styles: web-search-like, misspelled.`,
  },
  {
    id: "filter",
    label: "Filter in code",
    sub: "copied, leaked, unclear",
    tone: RAG_TONE.keyword,
    count: `${fmt(AFTER_FILTER)} cases`,
    note: `Drop ${DROPPED.copied} that reuse over 60% of the chunk's words, ${DROPPED.leaked} that\ncontain their own answer and ${DROPPED.unclear} that only make sense beside the chunk.`,
  },
  {
    id: "dedupe",
    label: "Deduplicate",
    sub: "question similarity ≥ 0.95",
    tone: RAG_TONE.keyword,
    count: `${fmt(POOLED)} cases`,
    note: `Drop ${DUPES} near-copies of each other or of cases already in the set.`,
  },
  {
    id: "relabel",
    label: "Re-label relevance",
    sub: "pool the whole index",
    tone: RAG_TONE.store,
    count: `${GAINED} relabelled`,
    note: `The seed is rarely the only answer: ${GAINED} of ${fmt(POOLED)} (${pct(GAINED / POOLED)}) gain a relevant\nchunk from another document, which would otherwise count as a miss.`,
  },
  {
    id: "review",
    label: "People review a sample",
    sub: `${REVIEW} drawn for thin cells`,
    tone: RAG_TONE.infra,
    count: `${ACCEPTED} accepted`,
    note: `${pct(ACCEPTED / REVIEW)} accepted, above the ${pct(ACCEPT_BAR)} bar. Rejected: 14 ambiguous, 12 wrong\nreference, 8 unrealistic, 4 answer leaked. Below the bar: fix the generator.`,
  },
  {
    id: "admit",
    label: "Admit, tagged synthetic",
    sub: "generator, prompt, seed ids",
    tone: RAG_TONE.infra,
    count: `${ADMIT} admitted`,
    note: `Into the next set version, tagged with generator model, prompt version\nand seed ids, so synthetic cases can be scored and retired as a group.`,
  },
] as const;

const rowY = (i: number) => 56 + i * 64;
const H = 50;

const shapes: LayoutShape[] = [
  { id: "h-stage", type: "text", x: 16, y: 20, w: 236, h: 24, label: "Stage", tone: RAG_TONE.infra, quiet: true },
  { id: "h-count", type: "text", x: 264, y: 20, w: 116, h: 24, label: "Archive", tone: RAG_TONE.infra, quiet: true },
  {
    id: "h-note",
    type: "text",
    x: 392,
    y: 20,
    w: 472,
    h: 24,
    label: "What it removes or adds",
    tone: RAG_TONE.infra,
    quiet: true,
  },
];

STAGES.forEach((s, i) => {
  const y = rowY(i);
  const step = i + 1;
  const people = s.id === "review" || s.id === "admit";
  shapes.push(
    {
      id: s.id,
      type: "box",
      x: 16,
      y,
      w: 236,
      h: H,
      label: s.label,
      sub: s.sub,
      tone: s.tone,
      fill: people ? "soft" : "pastel",
      highlight: s.id === "review" ? true : undefined,
      step,
    },
    {
      id: `${s.id}-n`,
      type: "cell",
      x: 264,
      y: y + 7,
      w: 116,
      h: 36,
      label: s.count,
      tone: RAG_TONE.infra,
      step,
    },
    {
      id: `${s.id}-note`,
      type: "text",
      x: 392,
      y: y + 5,
      w: 472,
      h: 40,
      label: s.note,
      tone: RAG_TONE.infra,
      step,
    }
  );
  if (i > 0) {
    shapes.push({ id: `a${i}`, type: "arrow", x: 0, y: 0, from: STAGES[i - 1].id, to: s.id, step });
  }
});

const footY = rowY(STAGES.length) + 2;
shapes.push({
  id: "foot",
  type: "text",
  x: 16,
  y: footY,
  w: 848,
  h: 40,
  label: `Generating from ${fmt(SEEDS)} seed chunks costs about ${genUsd.toFixed(2)} USD with the small model; reviewing ${REVIEW} costs about ${fmt(reviewUsd)} USD\n(${REVIEW_MINUTES} minutes a case at ${REVIEWER_USD_PER_HOUR} USD an hour). The people are the cost. All counts and rates illustrative.`,
  tone: RAG_TONE.infra,
  step: 7,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Synthetic questions, from seed chunks to admitted cases",
  width: 880,
  height: footY + 52,
  steps: [
    { title: `Sample ${SEEDS_PER_SOURCE} seed chunks from each of the ${SOURCES} sources` },
    { title: "Generate single-hop and multi-hop questions, with a persona and a style" },
    { title: "Filter in code: copied wording, leaked answers, unclear questions" },
    { title: "Remove near-duplicates" },
    { title: "Re-label relevance against the whole index" },
    { title: `People review ${REVIEW} drawn for thin cells` },
    { title: `Admit ${ADMIT}, tagged as synthetic` },
  ],
  shapes,
};

export default spec;
