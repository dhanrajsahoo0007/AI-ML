import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, docStrip, fmt, stripX, vector } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// Late chunking (page document-processing-chunking, "Technical mechanics" › "Late chunking"). Where the document's
// context enters each chunk vector. Stepper, 3 steps, one band per step:
//
// Step 1, chunk then embed: the help article "Recover two-factor access" (CORPUS.articleTokens = 1,100 tokens) is cut
//   into 3 chunks of 400 tokens with stride 350 (0–400, 350–750, 700–1,100, as in presets/rag.ts). Each chunk goes
//   through the embedder on its own, so chunk 3 never sees the article's title.
// Step 2, embed then chunk (late chunking): the whole article goes through a long-context embedder in one pass, giving
//   one vector per token (drawn as 22 cells of 50 tokens, as docStrip). Each chunk vector is the mean of the token
//   vectors in its span; those token vectors were computed with attention over all 1,100 tokens.
// Step 3, at the archive: a contract of SCALE_CORPUS.sources contracts.tokens (6,000) tokens fits in one pass of an
//   8,192-token embedder and gives chunksFor(6,000) = 17 chunk vectors. Longer documents are encoded as overlapping
//   macro chunks.
//
// Facts checked 2026-12-01 at https://arxiv.org/abs/2409.04701 (Günther et al., "Late Chunking: Contextual Chunk
// Embeddings Using Long-Context Embedding Models", v3) and its HTML version: chunking is applied after the transformer
// and just before mean pooling; no extra training; jina-embeddings-v2-small supports 8,192 tokens; texts longer than
// the window use "long late chunking", macro chunks with overlap tokens encoded separately.
//
// Geometry: width 860. Row labels x 4, w 150. Content x 170 to 648; notes x 664, w 190. Band 1 boxes w 150, gap 14.
// Band 2 strip 478 wide; chunk spans drawn as staggered brackets so their arrows never cross another span.
// Tones (two plus neutral): text blue, embedder and vectors pink, notes neutral. No highlight.

/** Window of the long-context embedder in the paper's method section (jina-embeddings-v2-small). */
const LONG_CONTEXT_TOKENS = 8_192;

const LX = 4;
const X0 = 170;
const W = 478;
const NOTE_X = 664;
const NOTE_W = 190;
const BAND = [30, 196, 456] as const;
const VEC_N = 8;
const VEC_CELL = 14;
const VEC_W = VEC_N * VEC_CELL;
const TOK = CORPUS.articleTokens;
const SPANS = [0, 1, 2].map((i) => [i * CORPUS.stride, Math.min(TOK, i * CORPUS.stride + CORPUS.chunkTokens)]);

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  step: number,
  tone: LayoutTone = RAG_TONE.infra
): LayoutShape => ({ id, type: "text", x, y, w, h, label, tone, step });

const arrow = (id: string, x: number, y1: number, y2: number, step: number): LayoutShape => ({
  id,
  type: "arrow",
  x,
  y: y1,
  w: 0,
  h: y2 - y1,
  step,
});

// ── Band 1: chunk, then embed ──
const b1 = BAND[0];
const BOX_W = 150;
const BOX_GAP = 14;
const boxX = (i: number) => X0 + i * (BOX_W + BOX_GAP);
const band1: LayoutShape[] = [
  text("l1", LX, b1 + 50, 150, 40, "Chunk, then embed\n(the usual way)", 1),
  ...SPANS.flatMap(([a, b], i): LayoutShape[] => {
    const x = boxX(i);
    const cx = x + BOX_W / 2;
    return [
      {
        id: `c1-${i}`,
        type: "box",
        x,
        y: b1,
        w: BOX_W,
        h: 44,
        label: `Chunk ${i + 1}`,
        sub: `tokens ${fmt(a)} to ${fmt(b)}`,
        tone: RAG_TONE.text,
        fill: "pastel",
        quiet: i > 0 || undefined,
        step: 1,
      },
      {
        id: `e1-${i}`,
        type: "box",
        x,
        y: b1 + 64,
        w: BOX_W,
        h: 32,
        label: "Embedder",
        tone: RAG_TONE.embedding,
        quiet: i > 0 || undefined,
        step: 1,
      },
      { id: `a1-${i}`, type: "arrow", x: 0, y: 0, from: `c1-${i}`, to: `e1-${i}`, step: 1 },
      arrow(`a1v-${i}`, cx, b1 + 98, b1 + 116, 1),
      ...vector(`v1-${i}`, cx - VEC_W / 2, b1 + 118, VEC_N, RAG_TONE.embedding, { cell: VEC_CELL, step: 1 }),
    ];
  }),
  text(
    "n1",
    NOTE_X,
    b1 + 30,
    NOTE_W,
    64,
    `${SPANS.length} passes of ${fmt(CORPUS.chunkTokens)} tokens.\nChunk 3 never sees the\ntitle "two-factor".`,
    1
  ),
];

// ── Band 2: embed, then chunk (late chunking) ──
const b2 = BAND[1];
const sx = (t: number) => stripX(t, X0, { tokens: TOK, width: W });
const STRIP_Y = b2 + 126;
const BRACKET_Y = [STRIP_Y + 28, STRIP_Y + 38, STRIP_Y + 48];
const VEC2_Y = b2 + 196;
const band2: LayoutShape[] = [
  text("l2", LX, b2 + 90, 150, 40, "Embed, then chunk\n(late chunking)", 2),
  {
    id: "doc2",
    type: "box",
    x: X0,
    y: b2,
    w: W,
    h: 44,
    label: "Whole article",
    sub: `"Recover two-factor access", ${fmt(TOK)} tokens`,
    tone: RAG_TONE.text,
    fill: "pastel",
    step: 2,
  },
  {
    id: "emb2",
    type: "box",
    x: X0,
    y: b2 + 64,
    w: W,
    h: 40,
    label: "Long-context embedder: one pass",
    sub: `every token attends to all ${fmt(TOK)}`,
    tone: RAG_TONE.embedding,
    fill: "pastel",
    step: 2,
  },
  { id: "a2", type: "arrow", x: 0, y: 0, from: "doc2", to: "emb2", step: 2 },
  arrow("a2s", X0 + W / 2, b2 + 106, STRIP_Y - 4, 2),
  ...docStrip("tok2", X0, STRIP_Y, {
    tokens: TOK,
    perCell: 50,
    width: W,
    h: 18,
    tone: RAG_TONE.embedding,
    step: 2,
  }).map((s) => ({ ...s, quiet: true })),
  ...SPANS.flatMap(([a, b], i): LayoutShape[] => {
    const y = BRACKET_Y[i];
    const cx = sx((a + b) / 2);
    return [
      {
        id: `br2-${i}`,
        type: "path",
        x: 0,
        y: 0,
        points: [
          [sx(a) + 1, y - 6],
          [sx(a) + 1, y],
          [sx(b) - 1, y],
          [sx(b) - 1, y - 6],
        ],
        tone: RAG_TONE.embedding,
        step: 2,
      },
      arrow(`a2v-${i}`, cx, y + 2, VEC2_Y - 2, 2),
      ...vector(`v2-${i}`, cx - VEC_W / 2, VEC2_Y, VEC_N, RAG_TONE.embedding, {
        cell: VEC_CELL,
        step: 2,
      }),
    ];
  }),
  text(
    "n2",
    NOTE_X,
    b2 + 60,
    NOTE_W,
    64,
    `One pass of ${fmt(TOK)} tokens.\nChunk vector = mean of its\ntoken vectors, which saw all.`,
    2
  ),
  text("n2b", NOTE_X, b2 + 150, NOTE_W, 44, "Same 3 spans, same 3\nvectors in the index.", 2),
  text("n2c", X0, VEC2_Y + 22, W, 18, "Mean-pool each chunk's token span", 2),
];

// ── Band 3: at the archive ──
const b3 = BAND[2];
const contract = SCALE_CORPUS.sources.find((s) => s.id === "contracts")!;
const fits = contract.tokens <= LONG_CONTEXT_TOKENS;
const band3: LayoutShape[] = [
  text("l3", LX, b3 + 22, 150, 40, "At the archive\n(one contract)", 3),
  {
    id: "doc3",
    type: "box",
    x: X0,
    y: b3,
    w: 150,
    h: 44,
    label: "Contract",
    sub: `${fmt(contract.tokens)} tokens`,
    tone: RAG_TONE.text,
    fill: "pastel",
    step: 3,
  },
  {
    id: "emb3",
    type: "box",
    x: X0 + 164,
    y: b3,
    w: 150,
    h: 44,
    label: fits ? "One pass" : "Macro chunks",
    sub: `${fmt(LONG_CONTEXT_TOKENS)}-token window`,
    tone: RAG_TONE.embedding,
    fill: "pastel",
    step: 3,
  },
  {
    id: "vec3",
    type: "box",
    x: X0 + 328,
    y: b3,
    w: 150,
    h: 44,
    label: `${contract.chunksPerDoc} chunk vectors`,
    sub: "pooled from that pass",
    tone: RAG_TONE.embedding,
    step: 3,
  },
  { id: "a3a", type: "arrow", x: 0, y: 0, from: "doc3", to: "emb3", step: 3 },
  { id: "a3b", type: "arrow", x: 0, y: 0, from: "emb3", to: "vec3", step: 3 },
  text(
    "n3",
    NOTE_X,
    b3 - 4,
    NOTE_W,
    64,
    "Longer than the window:\noverlapping macro chunks,\neach encoded on its own.",
    3
  ),
  text(
    "n3b",
    X0,
    b3 + 56,
    W,
    18,
    `${fmt(contract.tokens)} ≤ ${fmt(LONG_CONTEXT_TOKENS)} tokens, so all ${contract.chunksPerDoc} chunks share one pass`,
    3
  ),
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Late chunking: embed the document, then pool each chunk",
  width: 860,
  height: b3 + 90,
  steps: [
    { title: "Chunk, then embed: each chunk is embedded alone" },
    { title: "Embed, then chunk: pool token vectors that saw the whole article" },
    {
      title: `At the archive: a ${fmt(contract.tokens)}-token contract fits one ${fmt(LONG_CONTEXT_TOKENS)}-token pass`,
    },
  ],
  shapes: [...band1, ...band2, ...band3],
};

export default spec;
