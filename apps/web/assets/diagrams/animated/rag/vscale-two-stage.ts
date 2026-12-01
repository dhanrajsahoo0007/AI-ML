import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_FUNNEL, SCALE_INDEX, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Two-stage search on one shard of the archive (page vector-search-at-scale, "Core concepts"). Compressed INT8 vectors
// in RAM return an oversampled candidate list; the float32 copy on SSD rescores it; the top 100 go on to the merge.
// Steps: 1 graph search over INT8 vectors in RAM → 400 candidates · 2 read their full vectors from SSD · 3 rescore
// exactly, keep the top 100 · 4 what oversampling costs in SSD reads at peak.
//
// Working (SCALE_INDEX, SCALE_FUNNEL, SCALE_TRAFFIC in presets/rag-scale.ts, plus the local constants below):
// - One shard holds 64M ÷ 4 = 16.0M vectors: INT8 16.0M × 1,024 B = 16.4 GB in RAM; float32 16.0M × 4,096 B = 65.5 GB
//   on SSD.
// - Candidates: OVERSAMPLE 4 × top 100 = 400; their INT8 codes 400 × 1,024 B = 0.41 MB; their full vectors
//   400 × 4,096 B = 1.64 MB, one 4 KB read each.
// - Per query: 4 shards × 400 = 1,600 SSD reads (6.6 MB). Per copy of a shard at peak: 40.5 ÷ 3 replicas = 13.5
//   queries a second × 400 = 5,400 reads a second, 22.1 MB/s.
// Local constants (belong in the preset if other pages use them):
// - OVERSAMPLE = 4: the rescore multiplier the Hugging Face quantisation post used for its MTEB runs (top k = 100,
//   rescore_multiplier 4; https://huggingface.co/blog/embedding-quantization, checked 2026-12-01).
// - SSD_READS_PER_SECOND = 500,000: the DiskANN paper (Subramanya et al., NeurIPS 2019, §3.3) says NAND-flash SSDs
//   "can serve 500K+ random reads per second"; it also warns latency rises at full load, so this is a ceiling.
// The order of candidates after rescoring is illustrative.
//
// Geometry: two bands (RAM at y 40, SSD at y 214), the candidate strip on the right of each, cost text at the bottom.
// Eight cells stand for 400 candidates (50 each). Tones: the question orange, vectors pink, ranking lime, plus
// neutral. The kept top 100 is the one highlight.

const OVERSAMPLE = 4;
const SSD_READS_PER_SECOND = 500_000;

const I = SCALE_INDEX;
const k = SCALE_FUNNEL.candidates; // 100
const cand = OVERSAMPLE * k; // 400
const shardVectors = SCALE_CORPUS.chunks / I.shards; // 16.0M
const int8ShardGB = (shardVectors * I.bytes.int8) / 1e9; // 16.4
const f32ShardGB = (shardVectors * I.bytes.float32) / 1e9; // 65.5
const candInt8MB = (cand * I.bytes.int8) / 1e6; // 0.41
const candF32MB = (cand * I.bytes.float32) / 1e6; // 1.64
const perCopyQps = Math.round((SCALE_TRAFFIC.retrievalPeakPerSecond / I.replicas) * 10) / 10; // 13.5
const readsPerCopy = perCopyQps * cand; // 5,400
const readMBps = (readsPerCopy * I.bytes.float32) / 1e6; // 22.1
const queryReads = I.shards * cand; // 1,600
const queryMB = (queryReads * I.bytes.float32) / 1e6; // 6.6

const CELLS = 8;
const CELL = { w: 40, h: 34, gap: 6 } as const;
const STRIP_X = 470;
const cellX = (i: number) => STRIP_X + i * (CELL.w + CELL.gap);
const stripW = CELLS * CELL.w + (CELLS - 1) * CELL.gap; // 362
const keepCells = k / (cand / CELLS); // 2
const RESCORED = [3, 1, 6, 2, 4, 8, 5, 7]; // which approximate block each rescored block came from (illustrative)

const approx: LayoutShape[] = Array.from({ length: CELLS }, (_, i) => ({
  id: `a${i}`,
  type: "cell",
  x: cellX(i),
  y: 92,
  w: CELL.w,
  h: CELL.h,
  label: String(i + 1),
  tone: RAG_TONE.embedding,
  fill: "soft",
  quiet: i > 0 ? true : undefined,
  step: 1,
}));

const rescored: LayoutShape[] = RESCORED.map((from, i) => ({
  id: `r${i}`,
  type: "cell",
  x: cellX(i),
  y: 266,
  w: CELL.w,
  h: CELL.h,
  label: String(from),
  tone: RAG_TONE.rank,
  fill: i < keepCells ? "pastel" : "soft",
  highlight: i === 0 ? true : undefined,
  quiet: i > 0 ? true : undefined,
  step: 3,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "Two-stage search: compressed vectors in RAM, full vectors from SSD",
  width: 860,
  height: 470,
  steps: [
    { title: `Search INT8 vectors in RAM for ${OVERSAMPLE} × ${k} = ${cand} candidates` },
    { title: `Read the ${cand} full vectors from SSD: ${candF32MB.toFixed(1)} MB` },
    { title: `Rescore with full vectors and keep the top ${k}` },
    { title: `At peak: ${fmt(readsPerCopy)} SSD reads a second for each copy of a shard` },
  ],
  groups: [
    { id: "g-ram", title: "In RAM: one shard of 4", tone: RAG_TONE.infra, x: 20, y: 40, w: 410, h: 140 },
    { id: "g-ssd", title: "On SSD", tone: RAG_TONE.infra, x: 20, y: 214, w: 410, h: 140 },
  ],
  shapes: [
    {
      id: "q",
      type: "box",
      x: 40,
      y: 84,
      w: 110,
      h: 50,
      label: "Question",
      sub: "1 vector",
      tone: RAG_TONE.query,
      fill: "pastel",
      step: 1,
    },
    {
      id: "int8",
      type: "box",
      x: 190,
      y: 78,
      w: 220,
      h: 62,
      label: "INT8 vectors + graph",
      sub: `${(shardVectors / 1e6).toFixed(1)}M × ${fmt(I.bytes.int8)} B = ${int8ShardGB.toFixed(1)} GB`,
      tone: RAG_TONE.embedding,
      fill: "pastel",
      step: 1,
    },
    { id: "q-int8", type: "arrow", x: 0, y: 0, from: "q", to: "int8", step: 1 },
    {
      id: "a-title",
      type: "text",
      x: STRIP_X,
      y: 62,
      w: stripW,
      h: 20,
      label: `${cand} candidates in approximate order (a cell = 50)`,
      tone: RAG_TONE.infra,
      step: 1,
    },
    ...approx,
    {
      id: "a-note",
      type: "text",
      x: 40,
      y: 150,
      w: 370,
      h: 20,
      label: `the candidates' INT8 codes: ${cand} × ${fmt(I.bytes.int8)} B = ${candInt8MB.toFixed(2)} MB`,
      tone: RAG_TONE.infra,
      step: 1,
    },
    { id: "int8-a", type: "arrow", x: 0, y: 0, from: "int8", to: "a0", step: 1 },

    {
      id: "f32",
      type: "box",
      x: 40,
      y: 254,
      w: 370,
      h: 62,
      label: "float32 copy of the shard",
      sub: `${(shardVectors / 1e6).toFixed(1)}M × ${fmt(I.bytes.float32)} B = ${f32ShardGB.toFixed(1)} GB`,
      tone: RAG_TONE.embedding,
      fill: "soft",
      step: 2,
    },
    {
      id: "a-f32",
      type: "arrow",
      x: 0,
      y: 0,
      from: "a3",
      to: "f32",
      via: [
        [cellX(3) + CELL.w / 2, 196],
        [300, 196],
      ],
      label: `${cand} reads of 4 KB`,
      packet: true,
      step: 2,
    },
    {
      id: "r-title",
      type: "text",
      x: STRIP_X,
      y: 236,
      w: stripW,
      h: 20,
      label: "exact scores, new order",
      tone: RAG_TONE.infra,
      step: 3,
    },
    ...rescored,
    { id: "f32-r", type: "arrow", x: 0, y: 0, from: "f32", to: "r0", step: 3 },
    {
      id: "r-note",
      type: "text",
      x: STRIP_X,
      y: 308,
      w: stripW,
      h: 20,
      label: `first ${keepCells} cells = top ${k}, sent to the merge`,
      tone: RAG_TONE.infra,
      step: 3,
    },

    {
      id: "c1",
      type: "text",
      x: 20,
      y: 378,
      w: 820,
      h: 20,
      label: `Per query: ${I.shards} shards × ${cand} = ${fmt(queryReads)} SSD reads, ${queryMB.toFixed(1)} MB`,
      tone: RAG_TONE.infra,
      step: 4,
    },
    {
      id: "c2",
      type: "text",
      quiet: true,
      x: 20,
      y: 404,
      w: 820,
      h: 20,
      label: `Each copy of a shard: ${perCopyQps.toFixed(1)} queries a second × ${cand} = ${fmt(readsPerCopy)} reads a second, ${readMBps.toFixed(1)} MB/s`,
      tone: RAG_TONE.infra,
      step: 4,
    },
    {
      id: "c3",
      type: "text",
      quiet: true,
      x: 20,
      y: 430,
      w: 820,
      h: 20,
      label: `About ${Math.round((readsPerCopy / SSD_READS_PER_SECOND) * 100)}% of the ${fmt(SSD_READS_PER_SECOND)}+ random reads a second an SSD can serve`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
