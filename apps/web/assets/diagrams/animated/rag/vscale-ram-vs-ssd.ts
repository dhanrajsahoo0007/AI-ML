import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { LADDER, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// RAM against SSD at the top rung, 6.4B vectors (page vector-search-at-scale, "Technical mechanics"). All bars share
// one scale (GB). Vectors and graph only: metadata and keyword postings are left out of both designs.
// Steps: 1 a graph index with INT8 vectors in RAM, float32 on SSD for rescoring · 2 a disk-based index in the DiskANN
// layout: PQ codes in RAM, full vectors with their neighbour lists on SSD · 3 machines for each.
//
// Working (LADDER[3] and SCALE_INDEX.bytes in presets/rag-scale.ts):
// - 6.4B vectors. INT8 6.4B × 1,024 B = 6,553.6 GB; links 6.4B × 128 B = 819.2 GB; RAM 7,372.8 GB (7.4 TB).
//   float32 on SSD 6.4B × 4,096 B = 26,214.4 GB (26.2 TB).
// - Disk-based: PQ codes 6.4B × 64 B = 409.6 GB in RAM; SSD 26,214.4 + 819.2 = 27,033.6 GB (27.0 TB).
// - Machines at SCALE_INDEX.shardBudgetGB = 32 GB of index a node, 3 replicas: ceil(7,372.8 ÷ 32) = 231 shards × 3 =
//   693 nodes; ceil(409.6 ÷ 32) = 13 shards × 3 = 39 nodes, each with 27,033.6 ÷ 13 = 2,079.5 GB (2.1 TB) of SSD.
// Facts: DiskANN (Subramanya et al., NeurIPS 2019, §3.1-3.2) stores "the compressed vectors of all the data points in
// memory" and "the graph along with the full-precision vectors on the SSD"; its PQ example is 32 bytes a point. This
// figure uses the preset's 64 B PQ code and 128 B of links (32 neighbours) for both designs so the two compare like
// for like; DiskANN's own graphs use degree 64 to 128.
//
// Geometry: labels column at x 30 (100 wide); bars from x 150, 27,033.6 GB = 640 wide. Bars too thin for a label get
// a text label to their right. Tones: vectors pink, graph links violet, plus neutral; the PQ bar is the highlight.

const I = SCALE_INDEX;
const top = LADDER[3];
const n = top.chunks; // 6.4B
const GB = 1e9;
const int8GB = (n * I.bytes.int8) / GB;
const linksGB = (n * I.bytes.links) / GB;
const f32GB = (n * I.bytes.float32) / GB;
const pqGB = (n * I.bytes.pq) / GB;
const graphRamGB = int8GB + linksGB;
const diskSsdGB = f32GB + linksGB;
const graphShards = Math.ceil(graphRamGB / I.shardBudgetGB); // 231
const diskShards = Math.ceil(pqGB / I.shardBudgetGB); // 13
const ssdPerNodeTB = diskSsdGB / diskShards / 1000; // 2.1

const X = 150;
const FULL = 640;
const px = (gb: number) => Math.max(6, Math.round((FULL * gb) / diskSsdGB));
const BAR_H = 30;
const gbs = (v: number) => `${fmt(Math.round(v))} GB`;
/** Text width for a label at about 6.8 units a character, plus padding. */
const textW = (label: string) => Math.round(label.length * 6.8 + 12);

const rowLabel = (id: string, y: number, label: string, step: number): LayoutShape => ({
  id,
  type: "text",
  x: 30,
  y: y + 5,
  w: 100,
  h: 20,
  label,
  tone: RAG_TONE.infra,
  quiet: true,
  step,
});

const RAM_A = `${gbs(int8GB)} vectors + ${gbs(linksGB)} links = ${gbs(graphRamGB)}`;
const RAM_B = `PQ codes, ${I.bytes.pq} B a vector: ${gbs(pqGB)}`;

const A = { ram: 82, ssd: 126 } as const;
const B = { ram: 246, ssd: 290 } as const;

const shapes: LayoutShape[] = [
  // Step 1: graph index in memory
  rowLabel("a-ram-l", A.ram, "RAM", 1),
  {
    id: "a-int8",
    type: "cell",
    x: X,
    y: A.ram,
    w: px(int8GB),
    h: BAR_H,
    label: "INT8",
    tone: RAG_TONE.embedding,
    fill: "pastel",
    step: 1,
  },
  {
    id: "a-links",
    type: "cell",
    x: X + px(int8GB),
    y: A.ram,
    w: px(linksGB),
    h: BAR_H,
    tone: RAG_TONE.store,
    fill: "pastel",
    quiet: true,
    step: 1,
  },
  {
    id: "a-ram-t",
    type: "text",
    x: X + px(int8GB) + px(linksGB) + 10,
    y: A.ram + 5,
    w: textW(RAM_A),
    h: 20,
    label: RAM_A,
    tone: RAG_TONE.infra,
    step: 1,
  },
  rowLabel("a-ssd-l", A.ssd, "SSD", 1),
  {
    id: "a-f32",
    type: "cell",
    x: X,
    y: A.ssd,
    w: px(f32GB),
    h: BAR_H,
    label: `float32 copy for rescoring: ${gbs(f32GB)}`,
    tone: RAG_TONE.embedding,
    fill: "soft",
    quiet: true,
    step: 1,
  },

  // Step 2: disk-based index
  rowLabel("b-ram-l", B.ram, "RAM", 2),
  {
    id: "b-pq",
    type: "cell",
    x: X,
    y: B.ram,
    w: px(pqGB),
    h: BAR_H,
    tone: RAG_TONE.embedding,
    fill: "pastel",
    highlight: true,
    step: 2,
  },
  {
    id: "b-ram-t",
    type: "text",
    x: X + px(pqGB) + 12,
    y: B.ram + 5,
    w: textW(RAM_B),
    h: 20,
    label: RAM_B,
    tone: RAG_TONE.infra,
    step: 2,
  },
  rowLabel("b-ssd-l", B.ssd, "SSD", 2),
  {
    id: "b-f32",
    type: "cell",
    x: X,
    y: B.ssd,
    w: px(f32GB),
    h: BAR_H,
    label: `full vectors, each beside its neighbour list: ${gbs(diskSsdGB)}`,
    tone: RAG_TONE.embedding,
    fill: "soft",
    quiet: true,
    step: 2,
  },
  {
    id: "b-links",
    type: "cell",
    x: X + px(f32GB),
    y: B.ssd,
    w: px(linksGB),
    h: BAR_H,
    tone: RAG_TONE.store,
    fill: "pastel",
    quiet: true,
    step: 2,
  },

  // Step 3: machines
  {
    id: "m1",
    type: "text",
    x: 30,
    y: 360,
    w: 800,
    h: 20,
    label: `Graph index: ${fmt(Math.round(graphRamGB))} ÷ ${I.shardBudgetGB} GB → ${graphShards} shards × ${I.replicas} replicas = ${graphShards * I.replicas} nodes`,
    tone: RAG_TONE.infra,
    step: 3,
  },
  {
    id: "m2",
    type: "text",
    x: 30,
    y: 388,
    w: 800,
    h: 20,
    label: `Disk-based: ${fmt(Math.round(pqGB))} ÷ ${I.shardBudgetGB} GB → ${diskShards} shards × ${I.replicas} replicas = ${diskShards * I.replicas} nodes, ${ssdPerNodeTB.toFixed(1)} TB of SSD each`,
    tone: RAG_TONE.infra,
    quiet: true,
    step: 3,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: `RAM and SSD for ${n / 1e9} billion vectors`,
  width: 860,
  height: 424,
  steps: [
    { title: `Graph index: ${(graphRamGB / 1000).toFixed(1)} TB in RAM, float32 on SSD` },
    { title: `Disk-based index: ${fmt(Math.round(pqGB))} GB in RAM, the rest on SSD` },
    { title: `${graphShards * I.replicas} nodes against ${diskShards * I.replicas}` },
  ],
  groups: [
    {
      id: "g-a",
      title: "Graph index (HNSW): INT8 vectors and links in RAM",
      tone: RAG_TONE.infra,
      x: 20,
      y: 40,
      w: 820,
      h: 136,
    },
    {
      id: "g-b",
      title: "Disk-based index (DiskANN layout): PQ codes in RAM",
      tone: RAG_TONE.infra,
      x: 20,
      y: 204,
      w: 820,
      h: 136,
    },
  ],
  shapes,
};

export default spec;
