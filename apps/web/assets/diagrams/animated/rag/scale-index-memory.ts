import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Index memory at 64M chunks (page rag-at-scale, "Technical mechanics"), all from SCALE_INDEX in presets/rag-scale.ts.
// Top: one 1,024-dimension vector in four formats, bars drawn to scale (bytes), with the archive's total in each:
//   float32 4,096 B → 262.1 GB · INT8 1,024 B → 65.5 GB · binary 128 B → 8.2 GB · PQ 64 B → 4.1 GB.
// Middle: what one replica holds in memory with INT8 vectors, a bar to scale:
//   65.5 (vectors) + 8.2 (HNSW links, M = 16) + 12.8 (metadata) + 25.6 (keyword postings) = 112.1 GB;
//   the float32 copy (262.1 GB) stays on SSD to rescore the top candidates.
// Bottom: ceil(112.1 / 32 GB a shard) = 4 shards of 28.0 GB, 3 replicas each = 12 nodes of 64 GB.
// Steps: 1 one float32 vector · 2 three smaller formats · 3 the in-memory stack · 4 shards and replicas.
//
// Geometry: labels in a 110-wide column at x 20; bars from x 140, 700 wide at most (top: 4,096 B = 500 wide; middle:
// 112.1 GB = 700 wide). Tones (three plus neutral): vectors pink, graph links violet (the index), metadata and keyword
// postings teal (filters and keyword index), shards violet. INT8, the format kept in memory, is the one highlight.
// No external facts in this figure (the quantisation ratios are arithmetic: 4 bytes, 1 byte, 1 bit a dimension, and
// 64 one-byte PQ codes).

const I = SCALE_INDEX;
const X = 140;
const gb = (v: number) => `${v.toFixed(1)} GB`;

// ── Top: one vector, four formats ─────────────────────────────────────────────────────────────
const FORMATS = [
  { id: "f32", name: "float32", bytes: I.bytes.float32, total: I.float32GB, how: "4 bytes a number", step: 1 },
  { id: "int8", name: "INT8", bytes: I.bytes.int8, total: I.int8GB, how: "1 byte a number", step: 2 },
  { id: "bin", name: "binary", bytes: I.bytes.binary, total: I.binaryGB, how: "1 bit a number", step: 2 },
  { id: "pq", name: "PQ", bytes: I.bytes.pq, total: I.pqGB, how: "64 one-byte codes", step: 2 },
] as const;
const TOP = { y: 40, h: 30, gap: 10, w: 500 } as const;
/** Text width for a label at about 6.8 units a character (11-13 px text), plus padding. */
const textW = (label: string) => Math.round(label.length * 6.8 + 12);

const formats: LayoutShape[] = FORMATS.flatMap((f, i): LayoutShape[] => {
  const y = TOP.y + i * (TOP.h + TOP.gap);
  const w = Math.max(4, Math.round((TOP.w * f.bytes) / I.bytes.float32));
  const total = `${w >= 120 ? "" : `${fmt(f.bytes)} B, `}${f.how} → ${gb(f.total)}`;
  const quiet = f.step === 2 ? true : undefined;
  return [
    {
      id: `${f.id}-name`,
      type: "text",
      x: 20,
      y: y + 5,
      w: 110,
      h: 20,
      label: f.name,
      tone: RAG_TONE.infra,
      quiet,
      step: f.step,
    },
    {
      id: `${f.id}-bar`,
      type: "cell",
      x: X,
      y,
      w,
      h: TOP.h,
      label: w >= 120 ? `${fmt(f.bytes)} B` : undefined,
      tone: RAG_TONE.embedding,
      fill: "pastel",
      highlight: f.id === "int8" ? true : undefined,
      quiet: f.step === 2 && f.id !== "int8" ? true : undefined,
      step: f.step,
    },
    {
      id: `${f.id}-total`,
      type: "text",
      x: X + w + 10,
      y: y + 5,
      w: textW(total),
      h: 20,
      label: total,
      tone: RAG_TONE.infra,
      quiet,
      step: f.step,
    },
  ];
});

// ── Middle: one replica in memory ─────────────────────────────────────────────────────────────
const MID = { y: 236, h: 34, w: 700 } as const;
const PARTS = [
  { id: "m-vec", name: "INT8 vectors", v: I.int8GB, tone: RAG_TONE.embedding },
  { id: "m-links", name: "links", v: I.linksGB, tone: RAG_TONE.store },
  { id: "m-meta", name: "metadata", v: I.metadataGB, tone: RAG_TONE.keyword },
  { id: "m-post", name: "postings", v: I.postingsGB, tone: RAG_TONE.keyword },
] as const;
const partW = PARTS.map((p) => Math.round((MID.w * p.v) / I.memoryGB));
const partX = (i: number) => X + partW.slice(0, i).reduce((s, w) => s + w, 0);

const stack: LayoutShape[] = [
  {
    id: "m-title",
    type: "text",
    x: X,
    y: MID.y - 30,
    w: MID.w,
    h: 20,
    label: `One replica in memory: ${PARTS.map((p) => p.v.toFixed(1)).join(" + ")} = ${gb(I.memoryGB)}`,
    tone: RAG_TONE.infra,
    step: 3,
  },
  { id: "m-name", type: "text", x: 20, y: MID.y + 7, w: 110, h: 20, label: "in RAM", tone: RAG_TONE.infra, step: 3 },
  ...PARTS.flatMap((p, i): LayoutShape[] => [
    {
      id: p.id,
      type: "cell",
      x: partX(i),
      y: MID.y,
      w: partW[i],
      h: MID.h,
      label: p.name,
      tone: p.tone,
      fill: "pastel",
      quiet: i > 0 ? true : undefined,
      step: 3,
    },
    {
      id: `${p.id}-v`,
      type: "text",
      x: partX(i),
      y: MID.y + MID.h + 4,
      w: partW[i],
      h: 18,
      label: gb(p.v),
      tone: RAG_TONE.infra,
      step: 3,
    },
  ]),
  {
    id: "ssd",
    type: "text",
    x: X,
    y: MID.y + MID.h + 28,
    w: MID.w,
    h: 20,
    label: `On SSD, not in RAM: the float32 copy (${gb(I.float32GB)}) to rescore the top candidates`,
    tone: RAG_TONE.infra,
    step: 3,
  },
];

// ── Bottom: shards × replicas ─────────────────────────────────────────────────────────────────
const GRID = { y: 380, h: 30, gap: 8, colGap: 16 } as const;
const cellW = (MID.w - (I.shards - 1) * GRID.colGap) / I.shards;
const grid: LayoutShape[] = [
  {
    id: "g-title",
    type: "text",
    x: X,
    y: GRID.y - 28,
    w: MID.w,
    h: 20,
    label: `${gb(I.memoryGB)} ÷ ${I.shardBudgetGB} GB a shard → ${I.shards} shards of ${gb(I.perShardGB)}, × ${I.replicas} replicas = ${I.nodes} nodes`,
    tone: RAG_TONE.infra,
    step: 4,
  },
  ...Array.from({ length: I.replicas }, (_, r): LayoutShape[] => [
    {
      id: `g-r${r}`,
      type: "text",
      x: 20,
      y: GRID.y + r * (GRID.h + GRID.gap) + 5,
      w: 110,
      h: 20,
      label: `replica ${r + 1}`,
      tone: RAG_TONE.infra,
      step: 4,
    },
    ...Array.from({ length: I.shards }, (_, s): LayoutShape => ({
      id: `g-${r}-${s}`,
      type: "cell",
      x: Math.round(X + s * (cellW + GRID.colGap)),
      y: GRID.y + r * (GRID.h + GRID.gap),
      w: Math.round(cellW),
      h: GRID.h,
      label: `shard ${s + 1}: ${gb(I.perShardGB)}`,
      tone: RAG_TONE.store,
      fill: r === 0 ? "pastel" : "soft",
      quiet: r > 0 || s > 0 ? true : undefined,
      step: 4,
    })),
  ]).flat(),
  {
    id: "g-note",
    type: "text",
    x: X,
    y: GRID.y + I.replicas * (GRID.h + GRID.gap) + 2,
    w: MID.w,
    h: 20,
    label: `Each node: ${I.nodeGB} GB of RAM, at most ${I.shardBudgetGB} GB of index. Two replicas of a shard can fail.`,
    tone: RAG_TONE.infra,
    step: 4,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: `Index memory for ${SCALE_CORPUS.chunks / 1e6}M vectors`,
  width: 860,
  height: GRID.y + I.replicas * (GRID.h + GRID.gap) + 34,
  steps: [
    { title: `One ${fmt(I.dims)}-number vector in float32: ${fmt(I.bytes.float32)} bytes, ${gb(I.float32GB)} in all` },
    {
      title: `INT8, binary and PQ: ${[I.bytes.int8, I.bytes.binary, I.bytes.pq].map((b) => I.bytes.float32 / b).join(", ")} times smaller`,
    },
    { title: `One replica holds ${gb(I.memoryGB)} in memory; full vectors stay on SSD` },
    { title: `${I.shards} shards × ${I.replicas} replicas = ${I.nodes} nodes` },
  ],
  shapes: [...formats, ...stack, ...grid],
};

export default spec;
