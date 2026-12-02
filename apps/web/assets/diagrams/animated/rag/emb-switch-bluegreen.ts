import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_INGEST, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Blue-green for vectors at the archive (page rag-scenario-embedding-model-change, "Architecture"): moving 64M chunks
// from embedding model A (index v1) to model B (index v2) under live traffic. Goes further than reembed-migration.ts
// (the help-centre version): the system of record feeds a rate-limited backfill lane, parity checks gate the shadow,
// a canary comes before the cut-over, and the alias names an index together with the model that embeds its questions.
//
// Steps: 1 today (vectors tagged with model A; the alias sends questions to v1) · 2 dual write · 3 backfill of
// SCALE_CORPUS.chunks 64M rows on 4 of SCALE_INGEST.gpus 8 GPUs · 4 parity (counts per source, recall@100 against
// exact search) · 5 shadow reads with model B · 6 canary 5% → 25% → 50% · 7 cut-over: the alias points at v2 + model B,
// v1 still dual-written as the rollback · 8 retire v1 after the 14-day window.
// Local constants (ILLUSTRATIVE, same as emb-switch-timeline.ts): BACKFILL_GPUS = 4 (half the fleet, so live
// ingestion keeps the other half); canary shares 5%, 25%, 50%; rollback window 14 days.
// From the presets: SCALE_INDEX.memoryGB 112.1 GB a replica for each index; SCALE_TRAFFIC.retrievalPeakPerSecond 40.5.
//
// Grid: four columns x 95 | 330 | 565 | 795, three rows y 70 | 200 | 330 (one card in every cell). Index, alias and
// right-hand cards 160 wide, the rest 150. Short horizontal edges carry no label where the gap is under 80 units.
// Colour (four tones plus neutral): ingestion blue, both models pink, the database and both indexes violet (v2 the
// accent), the parity and shadow checks lime; the alias, questions, backfill lane and retirement neutral.
// Facts: Qdrant documents atomic alias switches ("all changes of aliases happen atomically"), checked 2026-12-02 at
// qdrant.tech/documentation/concepts/collections/ (cited on the page, not drawn).

const BACKFILL_GPUS = 4;
const CANARY = [5, 25, 50] as const;
const ROLLBACK_DAYS = 14;

const X = [95, 330, 565, 795] as const;
const ROW = { top: 70, mid: 200, bottom: 330 } as const;

const spec: DiagramSpec = {
  title: "Blue-green for vectors: moving 64M chunks to a new embedding model under live traffic",
  width: 880,
  height: 400,
  steps: [
    { title: "Today: every vector tagged with model A; questions reach v1 through an alias" },
    { title: "Dual write: changed chunks go through both models into v1 and v2" },
    {
      title: `Backfill: ${SCALE_CORPUS.chunks / 1e6}M chunk rows re-embedded on ${BACKFILL_GPUS} of ${SCALE_INGEST.gpus} GPUs, a low-priority lane`,
    },
    { title: "Parity: counts per source and recall@100 against exact search" },
    { title: "Shadow: live questions run on v2 with model B; users see nothing" },
    { title: `Canary: ${CANARY.join("%, then ")}% of users on v2` },
    { title: "Cut-over: the alias points at v2 and model B; v1 stays current for rollback" },
    { title: `Retire: after ${ROLLBACK_DAYS} days, delete v1 and stop model A` },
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
      id: "sor",
      label: "PostgreSQL",
      sub: `${SCALE_CORPUS.chunks / 1e6}M chunk rows`,
      icon: "logo:oss/postgresql",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[0],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "modelA",
      label: "Model A",
      sub: `${fmt(SCALE_INDEX.dims)} dims, live`,
      icon: "embedder",
      tone: RAG_TONE.embedding,
      x: X[1],
      y: ROW.top,
      w: 150,
    },
    {
      id: "v1",
      label: "Index v1",
      sub: `${SCALE_INDEX.memoryGB.toFixed(1)} GB a replica`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[2],
      y: ROW.top,
      w: 160,
    },
    {
      id: "alias",
      label: "Alias",
      sub: "index + its model",
      icon: "link",
      tone: RAG_TONE.infra,
      x: X[2],
      y: ROW.mid,
      w: 160,
    },
    {
      id: "questions",
      label: "Questions",
      sub: `${SCALE_TRAFFIC.retrievalPeakPerSecond.toFixed(1)} a second`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[3],
      y: ROW.mid,
      w: 160,
    },
    {
      id: "modelB",
      label: "Model B",
      sub: "candidate",
      icon: "embedder",
      tone: RAG_TONE.embedding,
      fill: "pastel",
      step: 2,
      x: X[1],
      y: ROW.bottom,
      w: 150,
    },
    {
      id: "v2",
      label: "Index v2",
      sub: `${SCALE_INDEX.memoryGB.toFixed(1)} GB a replica`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      step: 2,
      x: X[2],
      y: ROW.bottom,
      w: 160,
    },
    {
      id: "backfill",
      label: "Backfill",
      sub: `${BACKFILL_GPUS} of ${SCALE_INGEST.gpus} GPUs`,
      icon: "workers",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 3,
      x: X[0],
      y: ROW.bottom,
      w: 150,
    },
    {
      id: "parity",
      label: "Parity",
      sub: "counts, recall",
      icon: "scale",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 4,
      x: X[1],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "shadow",
      label: "Shadow",
      sub: "model B, logged",
      icon: "eye",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 5,
      x: X[3],
      y: ROW.bottom,
      w: 160,
    },
    {
      id: "retire",
      label: "Delete v1",
      sub: `after ${ROLLBACK_DAYS} days`,
      icon: "archive",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 8,
      x: X[3],
      y: ROW.top,
      w: 160,
    },
  ],
  edges: [
    // Step 1: today.
    { from: "sor", to: "ingest", label: "change log", packet: true },
    { from: "ingest", to: "modelA", packet: true, delay: 0.6, until: 7 },
    { from: "modelA", to: "v1", label: "upsert", packet: true, delay: 1.2, until: 7 },
    { from: "questions", to: "alias", label: "search", packet: true },
    { from: "alias", to: "v1", label: "model A query", packet: true, delay: 0.6, until: 6 },

    // Step 2: dual write.
    { from: "ingest", to: "modelB", label: "dual write", packet: true, delay: 0.6, labelAt: 0.78 },
    { from: "modelB", to: "v2", label: "upsert", packet: true, delay: 1.2 },

    // Step 3: the backfill lane reads the system of record.
    { from: "sor", to: "backfill", label: "all rows", packet: true },
    { from: "backfill", to: "modelB", packet: true, delay: 0.6 },

    // Step 4: parity between the two indexes.
    { from: "parity", to: "v1", dashed: true },
    { from: "parity", to: "v2", dashed: true },

    // Step 5: shadow reads.
    { from: "questions", to: "shadow", label: "copy", dashed: true, step: 5 },
    { from: "shadow", to: "v2", dashed: true, delay: 0.6 },

    // Step 6: canary, then step 7: cut-over with v1 kept as the rollback.
    {
      from: "alias",
      to: "v2",
      label: `canary ${CANARY[0]}% to ${CANARY[2]}%`,
      dashed: true,
      packet: true,
      step: 6,
      until: 6,
    },
    { from: "alias", to: "v2", label: "model B query", packet: true, delay: 0.6, step: 7 },
    { from: "alias", to: "v1", label: "rollback", dashed: true, step: 7, until: 7 },

    // Step 8: retire.
    { from: "retire", to: "v1", label: "delete", dashed: true },
  ],
};

export default spec;
