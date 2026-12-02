import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Page rag-production-stack, "Core concepts": three kinds of vector search product, kept apart. A library runs inside
// your process and gives you an index; an embedded database adds storage and metadata filters on one machine; a server
// or managed service adds the network API, durable storage, shards and replicas. FAISS, Chroma and Pinecone sit in
// different columns, which is why comparing them head to head misleads.
//
// Steps: 1 the library column (with the row titles) · 2 the embedded database · 3 the server or service · 4 the
// archive's row: one replica of the index is 112.1 GB on 4 shards × 3 replicas = 12 nodes (SCALE_INDEX), which only
// the third column provides out of the box.
//
// Facts in the cells, each checked on 2 December 2026 (NOTES.md): FAISS indexes include exact (flat), IVF, HNSW and
// PQ, with GPU versions (FAISS README); FAISS writes an index to a file with write_index and filters by id with an
// IDSelector (FAISS wiki); hnswlib filters by label and saves with save_index (README); Chroma's PersistentClient
// stores its files on disk, filters on metadata with `where`, and also runs as a server or as Chroma Cloud (Chroma
// docs); LanceDB is an "embedded retrieval library" (GitHub); sqlite-vec is a SQLite extension (README); Milvus
// offers DISKANN among its indexes (Milvus docs).
//
// Logos: the one cell about a single product with a logo in assets/logos/tech, DiskANN in Milvus, shows Milvus's. The
// server header has no room beside a logo for its four names; FAISS, hnswlib, ScaNN, Chroma, LanceDB and sqlite-vec
// have no logo.
//
// Geometry: a 140-wide row-title column at x 10, three 226-wide columns from x 160 (gap 8). Header row at y 14 (h 54),
// body rows from y 78, 46 tall with 8 between. Tones: the three column headers violet (stores), body cells neutral,
// the archive row violet with the server cell highlighted (the one highlight).

const TITLE_W = 140;
const COL_W = 226;
const GAP = 8;
const colX = (i: number) => 10 + TITLE_W + GAP + i * (COL_W + GAP);
const ROW_H = 46;
const rowY = (i: number) => 78 + i * (ROW_H + GAP);

const KINDS = [
  { id: "lib", label: "Library", sub: "FAISS · hnswlib · ScaNN" },
  { id: "emb", label: "Embedded database", sub: "Chroma · LanceDB · sqlite-vec" },
  { id: "srv", label: "Server or service", sub: "Qdrant · Pinecone · Milvus · pgvector" },
] as const;

const ROWS: { id: string; title: string; cells: [string, string, string] }[] = [
  {
    id: "runs",
    title: "Where it runs",
    cells: ["Inside your process", "Inside your process,\nfiles on local disk", "Separate servers,\nover the network"],
  },
  {
    id: "index",
    title: "Index",
    cells: ["Flat, IVF, HNSW, PQ;\nGPU (FAISS)", "An ANN index\nover local files", "HNSW and more;\nDiskANN in Milvus"],
  },
  {
    id: "persist",
    title: "Persistence",
    cells: ["You write the index\nto a file", "Saved to disk\nas you add", "Durable storage,\nsnapshots, backups"],
  },
  {
    id: "filter",
    title: "Filtering",
    cells: ["By id only", "Metadata filters\nin the query", "Metadata filters\nduring the search"],
  },
  {
    id: "scale",
    title: "Scale out",
    cells: ["You build shards\nand replicas", "One machine", "Shards and replicas\nacross nodes"],
  },
];

const ARCHIVE_ROW = ROWS.length;
const archiveCells = [
  "A building block:\nyou add the rest",
  "No shards or replicas:\none node's limits",
  `${SCALE_INDEX.shards} shards × ${SCALE_INDEX.replicas} replicas\n= ${SCALE_INDEX.nodes} nodes`,
];

const header: LayoutShape[] = KINDS.map((k, i) => ({
  id: `h-${k.id}`,
  type: "box",
  x: colX(i),
  y: 14,
  w: COL_W,
  h: 54,
  label: k.label,
  sub: k.sub,
  tone: RAG_TONE.store,
  fill: "pastel",
  step: i + 1,
}));

const titles: LayoutShape[] = [...ROWS.map((r) => r.title), `Archive: ${SCALE_INDEX.memoryGB.toFixed(1)} GB`].map(
  (t, r) => ({
    id: `t-${r}`,
    type: "text",
    x: 10,
    y: rowY(r),
    w: TITLE_W,
    h: ROW_H,
    label: t,
    tone: RAG_TONE.infra,
    step: r === ARCHIVE_ROW ? 4 : 1,
  })
);

const body: LayoutShape[] = ROWS.flatMap((r, ri) =>
  r.cells.map((c, ci): LayoutShape => ({
    id: `c-${r.id}-${KINDS[ci].id}`,
    type: "box",
    x: colX(ci),
    y: rowY(ri),
    w: COL_W,
    h: ROW_H,
    label: c,
    ...(r.id === "index" && KINDS[ci].id === "srv" ? { icon: "logo:oss/milvus" } : {}),
    tone: RAG_TONE.infra,
    quiet: true,
    step: ci + 1,
  }))
);

const archive: LayoutShape[] = archiveCells.map((c, ci) => ({
  id: `a-${KINDS[ci].id}`,
  type: "box",
  x: colX(ci),
  y: rowY(ARCHIVE_ROW),
  w: COL_W,
  h: ROW_H,
  label: c,
  tone: RAG_TONE.store,
  ...(ci === 2 ? { highlight: true as const } : {}),
  step: 4,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "Library, embedded database, server or service",
  width: 860,
  height: rowY(ARCHIVE_ROW) + ROW_H + 14,
  shapes: [...header, ...titles, ...body, ...archive],
  steps: [
    { title: "A library: an index inside your process, and nothing else" },
    { title: "An embedded database: storage and metadata filters, still one machine" },
    { title: "A server or service: a network API, durable storage, shards and replicas" },
    {
      title: `The archive: ${SCALE_INDEX.memoryGB.toFixed(1)} GB a replica needs ${SCALE_INDEX.shards} shards × ${SCALE_INDEX.replicas} replicas`,
    },
  ],
};

export default spec;
