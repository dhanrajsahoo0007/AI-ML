import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE, SEMCACHE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_QUESTIONS, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Where one document lives in the archive's RAG system (page rag-scenario-document-deletion, "Core concepts"): a
// single 17-chunk contract and every copy the pipeline made of it, in four groups.
// Steps: 1 ingest-time copies · 2 index entries across the replicas · 3 serving copies (caches, memory, logs) ·
// 4 offline copies (evaluation sets, snapshots, backups, training data).
//
// Numbers, from the presets:
// - The contract: SCALE_CORPUS.sources "contracts", 6,000 tokens → chunksFor = 17 chunks.
// - Enrichment: one summary line and keywords per chunk (SCALE_ENRICH works per chunk) = 17 rows; SCALE_QUESTIONS
//   perChunk 3 hypothetical questions = 51 question texts. System of record: 17 + 17 + 51 = 85 rows.
// - Index, per replica: 17 chunk vectors + 51 question vectors = 68 INT8 vectors, 17 float32 rescoring copies on SSD,
//   17 chunks of keyword postings. × SCALE_INDEX.replicas 3: 204 + 51 + 51 = 306 entries.
// - Live total: 2 files (source, parsed) + 85 rows + 306 index entries = 393.
// - Retrieval log: SCALE_TRAFFIC.perDay 1,000,000 × TOP_K 5 = 5,000,000 rows a day; × LOG_DAYS 30 = 150M rows.
//   Rows for this contract if retrieval were spread evenly over the 64M chunks: 17 × 30 × 5M ÷ 64M = 39.8, about 40.
// - Semantic cache TTL: SEMCACHE.ttlHours 24 (a TTL alone serves a cached answer for up to a day after the delete).
// - Snapshots: SNAPSHOT_DAYS 14 daily index snapshots, one per node (Qdrant snapshots are per collection per node),
//   SCALE_INDEX.nodes 12 → 168 snapshot files. BACKUP_NIGHTS 35 nightly database backups.
// Local constants (ILLUSTRATIVE): LOG_DAYS = 30 (the retention used on rag-security-and-red-teaming),
// SNAPSHOT_DAYS = 14, BACKUP_NIGHTS = 35.
//
// Geometry: the document as one box at the top centre (the one highlight); four columns 195 wide at
// x 20 | 235 | 450 | 665, each under a header the arrow from the document points at; boxes 48 tall every 60 from y 140.
// Tones (three plus neutral): ingest-time copies blue (text), index entries violet (stores), serving copies green
// (answers), offline copies neutral.
// Facts: Qdrant snapshots "are tar archive files that contain data and configuration of a specific collection on a
// specific node at a specific time" (qdrant.tech/documentation/snapshots/, checked 2026-12-02).

const LOG_DAYS = 30;
const SNAPSHOT_DAYS = 14;
const BACKUP_NIGHTS = 35;

const contract = SCALE_CORPUS.sources.find((s) => s.id === "contracts")!;
const chunks = contract.chunksPerDoc; // 17
const questions = chunks * SCALE_QUESTIONS.perChunk; // 51
const reps = SCALE_INDEX.replicas; // 3
const recordRows = chunks + chunks + questions; // 85
const indexEntries = (chunks + questions) * reps + chunks * reps + chunks * reps; // 306
const liveCopies = 2 + recordRows + indexEntries; // 393
const logRowsPerDay = SCALE_TRAFFIC.perDay * TOP_K; // 5,000,000
const logRows = logRowsPerDay * LOG_DAYS; // 150M
const contractLogRows = Math.round((chunks * LOG_DAYS * logRowsPerDay) / SCALE_CORPUS.chunks); // 40
const snapshotFiles = SNAPSHOT_DAYS * SCALE_INDEX.nodes; // 168

const COL = { w: 195, xs: [20, 235, 450, 665] as const } as const;
const BOX = { h: 48, top: 140, pitch: 60 } as const;
const HEADER_Y = 106;

const COLUMNS: {
  id: string;
  title: string;
  tone: LayoutTone;
  fill: "pastel" | "paper";
  step: number;
  items: [string, string][];
}[] = [
  {
    id: "ingest",
    title: "Ingest-time copies",
    tone: RAG_TONE.text,
    fill: "pastel",
    step: 1,
    items: [
      ["Source file", "1 object + old versions"],
      ["Parsed elements", "1 file of typed elements"],
      ["Chunk rows", `${chunks} in PostgreSQL`],
      ["Enrichment", `${chunks} summaries, ${questions} questions`],
    ],
  },
  {
    id: "index",
    title: "Index entries",
    tone: RAG_TONE.store,
    fill: "pastel",
    step: 2,
    items: [
      ["Chunk vectors", `${chunks} × ${reps} replicas = ${chunks * reps}`],
      ["Question vectors", `${questions} × ${reps} replicas = ${questions * reps}`],
      ["float32 copies on SSD", `${chunks} × ${reps} replicas = ${chunks * reps}`],
      ["Keyword postings", `${chunks} chunks × ${reps} = ${chunks * reps}`],
    ],
  },
  {
    id: "serve",
    title: "Serving copies",
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 3,
    items: [
      ["Answer caches", `answers citing it, ${SEMCACHE.ttlHours} h TTL`],
      ["Retrieval cache", "its chunk ids per query"],
      ["Conversation memory", "facts from its answers"],
      ["Logs and traces", `≈${contractLogRows} of ${logRows / 1e6}M log rows`],
    ],
  },
  {
    id: "offline",
    title: "Offline copies",
    tone: RAG_TONE.infra,
    fill: "paper",
    step: 4,
    items: [
      ["Evaluation sets", "cases quoting or labelling it"],
      ["Index snapshots", `${SNAPSHOT_DAYS} days × ${SCALE_INDEX.nodes} nodes = ${snapshotFiles}`],
      ["Database backups", `${BACKUP_NIGHTS} nightly copies`],
      ["Fine-tuning data", "if a model trained on it"],
    ],
  },
];

const doc: LayoutShape = {
  id: "doc",
  type: "box",
  x: 290,
  y: 20,
  w: 300,
  h: 52,
  label: `One contract: ${chunks} chunks`,
  sub: `${fmt(contract.tokens)} tokens, ${fmt(liveCopies)} live copies`,
  tone: RAG_TONE.text,
  fill: "pastel",
  highlight: true,
  step: 1,
};

const boxes: LayoutShape[] = COLUMNS.flatMap((c, ci) =>
  c.items.map(([label, sub], i): LayoutShape => ({
    id: `${c.id}-${i}`,
    type: "box",
    x: COL.xs[ci],
    y: BOX.top + i * BOX.pitch,
    w: COL.w,
    h: BOX.h,
    label,
    sub,
    tone: c.tone,
    fill: c.fill,
    step: c.step,
  }))
);

const headers: LayoutShape[] = COLUMNS.map((c, ci): LayoutShape => ({
  id: `${c.id}-h`,
  type: "text",
  x: COL.xs[ci],
  y: HEADER_Y,
  w: COL.w,
  h: 22,
  label: c.title,
  tone: c.tone,
  step: c.step,
}));

const arrows: LayoutShape[] = COLUMNS.map((c): LayoutShape => ({
  id: `${c.id}-a`,
  type: "arrow",
  x: 0,
  y: 0,
  from: "doc",
  to: `${c.id}-h`,
  step: c.step,
}));

const bottom = BOX.top + 3 * BOX.pitch + BOX.h;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Where one 17-chunk contract lives in a RAG system at 64M chunks",
  width: 880,
  height: bottom + 20,
  steps: [
    { title: `Ingest-time copies: the file, its parse and ${recordRows} rows in PostgreSQL` },
    { title: `Index entries: ${indexEntries} across ${reps} replicas, ${liveCopies} live copies in all` },
    { title: "Serving copies: caches, memory and logs that quote it or point at it" },
    {
      title: `Offline copies: evaluation sets, ${snapshotFiles} snapshot files, ${BACKUP_NIGHTS} backups, training data`,
    },
  ],
  shapes: [doc, ...headers, ...arrows, ...boxes],
};

export default spec;
