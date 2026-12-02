import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Moving the archive's vectors from pgvector inside PostgreSQL to a dedicated engine under live traffic (page
// rag-scenario-vector-store-migration, "Architecture"). Unlike emb-switch-bluegreen.ts (a model change), no vector is
// re-embedded: the indexer and the backfill copy the stored vectors, and the old index stays current for free because
// it lives in the system of record.
//
// Steps: 1 today (PostgreSQL answers vector searches through pgvector) · 2 the new collection and dual writes from the
// change log · 3 backfill of SCALE_CORPUS.chunks 64M rows · 4 parity · 5 shadow reads · 6 canary 5% → 25% → 50% ·
// 7 cut-over, pgvector kept as the rollback · 8 drop the HNSW index after the rollback window.
// Local constants (ILLUSTRATIVE; candidates for the preset):
// - UPSERTS_PER_SECOND = 2,000 into the new store during the backfill (rate-limited so live writes and the graph build
//   keep up): 64,000,000 ÷ 2,000 = 32,000 s = 8.9 hours.
// - Canary shares 5%, 25%, 50% and a 14-day rollback window (the same as emb-switch-bluegreen.ts).
// From the presets: SCALE_INDEX.memoryGB 112.1 GB a replica and SCALE_INDEX.nodes 12 for the new store;
// SCALE_TRAFFIC.retrievalPeakPerSecond 40.5.
//
// Grid: four columns x 95 | 330 | 565 | 795, three rows y 70 | 200 | 330; cards 150 or 160 wide (PostgreSQL 180, for its sub line). The two long edges
// from the search service run diagonally between the rows.
// Colour (three tones plus neutral): ingestion and the change log blue (text), PostgreSQL and the new store violet
// (stores; the new store is the accent), parity lime (ranking and scores); search, questions, indexer, backfill and
// retirement neutral.
// Facts (cited on the page, not drawn): pgvector "Use COPY for bulk loading data" and add indexes after loading;
// Qdrant "points with the same id will be overwritten when re-uploaded" and payload indexes go in "before you start
// uploading points" (github.com/pgvector/pgvector; qdrant.tech/documentation/manage-data/points/ and
// .../manage-data/bulk-upload/, checked 2026-12-02).

const UPSERTS_PER_SECOND = 2_000;
const CANARY = [5, 25, 50] as const;
const ROLLBACK_DAYS = 14;
const backfillHours = SCALE_CORPUS.chunks / UPSERTS_PER_SECOND / 3_600; // 8.9

const X = [95, 330, 565, 795] as const;
const ROW = { top: 70, mid: 200, bottom: 330 } as const;
const chunksM = `${SCALE_CORPUS.chunks / 1e6}M`;

const spec: DiagramSpec = {
  title: "Moving 64M vectors from pgvector to a dedicated engine under live traffic",
  width: 880,
  height: 400,
  steps: [
    { title: "Today: PostgreSQL holds the rows and answers vector searches through pgvector" },
    { title: "Dual write: the change log feeds an indexer that copies each vector to the new store" },
    {
      title: `Backfill: ${chunksM} rows upserted at ${UPSERTS_PER_SECOND.toLocaleString("en-US")} a second, ${backfillHours.toFixed(1)} hours`,
    },
    { title: "Parity: overlap and recall@100 against exact search, slice by slice" },
    { title: "Shadow: live questions also run on the new store; users see the old results" },
    { title: `Canary: ${CANARY.join("%, then ")}% of users read the new store` },
    { title: "Cut-over: all reads go to the new store; pgvector stays current as the rollback" },
    { title: `Retire: after ${ROLLBACK_DAYS} days, drop the HNSW index; the vector column stays` },
  ],
  zones: [],
  nodes: [
    {
      id: "ingest",
      label: "Ingestion",
      sub: "changed chunks",
      icon: "chunk",
      tone: RAG_TONE.text,
      fill: "pastel",
      x: X[0],
      y: ROW.top,
      w: 150,
    },
    {
      id: "pg",
      label: "PostgreSQL",
      sub: `${chunksM} rows + pgvector`,
      icon: "logo:oss/postgresql",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[0],
      y: ROW.mid,
      w: 180,
    },
    {
      id: "search",
      label: "Search service",
      sub: "filters and gates",
      icon: "search",
      tone: RAG_TONE.infra,
      x: X[2],
      y: ROW.top,
      w: 160,
    },
    {
      id: "questions",
      label: "Questions",
      sub: `${SCALE_TRAFFIC.retrievalPeakPerSecond.toFixed(1)} a second`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[3],
      y: ROW.top,
      w: 160,
    },
    {
      id: "log",
      label: "Change log",
      sub: "outbox",
      icon: "log",
      tone: RAG_TONE.text,
      fill: "soft",
      step: 2,
      x: X[1],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "indexer",
      label: "Indexer",
      sub: "copies vectors",
      icon: "workers",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[2],
      y: ROW.mid,
      w: 160,
    },
    {
      id: "store",
      label: "New store",
      sub: `${SCALE_INDEX.nodes} nodes, ${SCALE_INDEX.memoryGB.toFixed(1)} GB`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      step: 2,
      x: X[3],
      y: ROW.mid,
      w: 160,
    },
    {
      id: "backfill",
      label: "Backfill",
      sub: `${UPSERTS_PER_SECOND.toLocaleString("en-US")} a second`,
      icon: "workers",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 3,
      x: X[1],
      y: ROW.bottom,
      w: 150,
    },
    {
      id: "parity",
      label: "Parity",
      sub: "overlap, recall",
      icon: "scale",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 4,
      x: X[1],
      y: ROW.top,
      w: 150,
    },
    {
      id: "retire",
      label: "Drop HNSW",
      sub: `after ${ROLLBACK_DAYS} days`,
      icon: "archive",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 8,
      x: X[0],
      y: ROW.bottom,
      w: 160,
    },
  ],
  edges: [
    // Step 1: today.
    { from: "ingest", to: "pg", label: "commit", packet: true },
    { from: "questions", to: "search", packet: true },
    { from: "search", to: "pg", label: "pgvector query", packet: true, delay: 0.6, until: 6, labelAt: 0.35 },

    // Step 2: dual write from the change log.
    { from: "pg", to: "log", packet: true },
    { from: "log", to: "indexer", packet: true, delay: 0.6 },
    { from: "indexer", to: "store", label: "upsert", packet: true, delay: 1.2 },

    // Step 3: the backfill reads every row.
    { from: "pg", to: "backfill", label: "all rows", packet: true },
    { from: "backfill", to: "store", label: "same vectors", packet: true, delay: 0.6, labelAt: 0.62 },

    // Step 4: parity between the stores.
    { from: "parity", to: "pg", label: "exact top 100", dashed: true },
    { from: "parity", to: "store", dashed: true },

    // Step 5 to 7: shadow, canary, cut-over.
    { from: "search", to: "store", label: "shadow copy", dashed: true, step: 5, until: 5 },
    {
      from: "search",
      to: "store",
      label: `canary ${CANARY[0]}% to ${CANARY[2]}%`,
      dashed: true,
      packet: true,
      step: 6,
      until: 6,
    },
    { from: "search", to: "store", label: "all reads", packet: true, step: 7 },
    { from: "search", to: "pg", label: "rollback", dashed: true, step: 7, until: 7, labelAt: 0.35 },

    // Step 8: retire the old index.
    { from: "retire", to: "pg", label: "drop index", dashed: true },
  ],
};

export default spec;
