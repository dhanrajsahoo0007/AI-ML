import type { DiagramNode, DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_FUNNEL, SCALE_INDEX, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// One query against the sharded archive index (page vector-search-at-scale, "Architecture"): 4 shards × 3 replicas
// (SCALE_INDEX). Steps: 1 the coordinator sends the query to one replica of every shard · 2 each shard returns its top
// 100 and the coordinator merges 4 × 100 = 400 into the top 100 · 3 the slowest shard sets the latency · 4 a replica
// fails and its share of traffic moves to the two other copies of that shard.
//
// Working: 4 shards of 28.0 GB, 3 replicas each = 12 nodes. Merge: 4 × 100 = 400 candidates → top 100
// (SCALE_FUNNEL.candidates). Traffic: 40.5 retrievals a second at peak (SCALE_TRAFFIC) reach every shard, so each of
// the 3 copies of a shard serves 40.5 ÷ 3 = 13.5 a second; with one copy down the other two serve 40.5 ÷ 2 = 20.3.
// The per-shard latencies (12, 14, 95, 13 ms) are illustrative.
// Facts: Qdrant documents this fan-out (a node "fans out the query to the relevant shards, merges the partial results";
// https://qdrant.tech/documentation/scaling/distributed_deployment/, checked 2026-12-01).
//
// Layout: the question, the coordinator and the result in a row at y 60; four shard zones below (x 20, 230, 440,
// 650; 200 wide), replicas at y 200, 310, 420. Fan-out edges run along a bus at y 104 and drop into each column;
// zone titles stay short so the drops clear their tabs. Step 3 and 4 add red notes at y 496 under shards 3 and 2.
// Rerouted edges in step 4 run down the corridor at x 225, between shards 1 and 2. Tones: question orange, shards violet,
// the merged result lime, failure red; coordinator neutral.

const I = SCALE_INDEX;
const T = SCALE_TRAFFIC.retrievalPeakPerSecond;
const k = SCALE_FUNNEL.candidates;
const COL = [125, 335, 545, 755] as const;
const ROW = [200, 310, 420] as const;
const BUS = 104;
const CORRIDOR = 225;
const LAT_MS = [12, 14, 95, 13] as const; // illustrative
const W = 170;
const perCopy = (T / I.replicas).toFixed(1); // 13.5
const perCopyDown = (T / (I.replicas - 1)).toFixed(1); // 20.3

const replicas: DiagramNode[] = COL.flatMap((x, s) =>
  ROW.map((y, r) => ({
    id: `s${s + 1}r${r + 1}`,
    label: `Replica ${r + 1}`,
    sub: r === 0 ? `${perCopy} q/s · ${LAT_MS[s]} ms` : `${perCopy} q/s`,
    icon: "server",
    tone: RAG_TONE.store,
    fill: r === 0 ? ("pastel" as const) : ("soft" as const),
    x,
    y,
    w: W,
    h: 56,
  }))
);

const spec: DiagramSpec = {
  title: "One query fans out to every shard and waits for the slowest",
  width: 880,
  height: 540,
  steps: [
    { title: `One query goes to all ${I.shards} shards, one replica each` },
    { title: `The coordinator merges ${I.shards} × ${k} = ${I.shards * k} into the top ${k}` },
    { title: `The slowest shard sets the latency: ${Math.max(...LAT_MS)} ms, not ${LAT_MS[0]}` },
    { title: `A replica fails: the other 2 copies serve ${perCopyDown} q/s each` },
  ],
  zones: COL.map((x, s) => ({
    id: `z${s + 1}`,
    title: `Shard ${s + 1}`,
    tone: RAG_TONE.store,
    x: x - 105,
    y: 140,
    w: 200,
    h: 320,
  })),
  nodes: [
    {
      id: "q",
      label: "Question",
      sub: `${T.toFixed(1)} a second at peak`,
      icon: "search",
      tone: RAG_TONE.query,
      x: 110,
      y: 60,
      w: 180,
    },
    {
      id: "coord",
      label: "Coordinator",
      sub: `${I.shards} shards of ${I.perShardGB.toFixed(1)} GB`,
      icon: "coordinator",
      tone: RAG_TONE.infra,
      x: 440,
      y: 60,
      w: 170,
    },
    {
      id: "top",
      label: `Top ${k}`,
      sub: "to the reranker",
      icon: "reranker",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 2,
      x: 760,
      y: 60,
      w: 160,
    },
    ...replicas,
    {
      id: "slow",
      label: "Waits for shard 3",
      sub: `${Math.max(...LAT_MS)} ms: a cold cache`,
      icon: "timer",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 3,
      x: COL[2],
      y: 496,
      w: 190,
    },
    {
      id: "down",
      label: "Replica 1 down",
      sub: `2 copies left: ${perCopyDown} q/s`,
      icon: "server",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 4,
      x: COL[1],
      y: 496,
      w: 190,
    },
  ],
  edges: [
    { from: "q", to: "coord", packet: true },
    ...COL.map((_, s) => ({
      from: "coord",
      to: `s${s + 1}r1`,
      bidirectional: true,
      packet: true,
      label: s === 3 ? `query out, top ${k} back` : undefined,
      until: s === 1 ? 3 : undefined,
      via: [
        [440, BUS],
        [COL[s], BUS],
      ] as [number, number][],
    })),
    { from: "coord", to: "top", label: `${I.shards * k} → ${k}`, packet: true, delay: 1.2, step: 2 },
    ...[2, 3].map((r) => ({
      from: "coord",
      to: `s2r${r}`,
      bidirectional: true,
      packet: true,
      dashed: r === 3,
      step: 4,
      via: [
        [440, BUS],
        [CORRIDOR, BUS],
        [CORRIDOR, ROW[r - 1]],
      ] as [number, number][],
    })),
  ],
};

export default spec;
