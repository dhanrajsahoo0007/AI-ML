import type { DiagramEdge, DiagramNode, DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_QUESTIONS } from "@/components/diagrams/presets/rag-scale";

// Lineage that makes deletion one query (page rag-scenario-document-deletion, "Architecture"): every artefact derived
// from a document records the document id and version, or the chunk ids it used, and a lineage table maps a document
// to every id. A deletion is an event on the change log; the deny-list hides the document at once, one worker purges
// each store by id, and the change log keeps every deletion so a restore replays them before it serves.
//
// Steps: 1 chunk rows and the source file carry doc_id + version · 2 index entries carry doc_id · 3 serving copies
// record chunk ids · 4 offline copies too · 5 the deletion event and the deny-list · 6 purge by id in every store ·
// 7 restore replays the deletions.
// Numbers, from the presets: the contract has SCALE_CORPUS.sources "contracts" chunksPerDoc = 17 chunks; index
// entries (17 + 17 × SCALE_QUESTIONS.perChunk 3) × SCALE_INDEX.replicas 3 + 17 float32 × 3 + 17 postings × 3 = 306.
// Local constants (ILLUSTRATIVE): DOC_ID "d-48213", version 3; STOP_MINUTES 15 (the page's stop-serving target).
//
// Grid: top and bottom rows of five cards (160 wide, x 88 | 264 | 440 | 616 | 792; y 70 and 350); a middle row with the
// deny-list (x 95), the lineage table (x 440, the accent) and the change log (x 792), y 210. Lineage edges run from
// every artefact to the lineage table and carry no labels; only the middle row's edges are labelled.
// Colour (four tones plus neutral): ingest-time text blue, stores violet (the lineage table the accent), keyword index
// and deny-list filter teal, caches and memory green; change log, logs and evaluation sets neutral.
// Facts (cited on the page, not drawn): Qdrant deletes points by a payload filter and Elasticsearch has
// _delete_by_query (qdrant.tech/documentation/manage-data/points/, elastic.co API docs; checked 2026-12-02).

const DOC_ID = "d-48213";
const VERSION = 3;
const STOP_MINUTES = 15;

const contract = SCALE_CORPUS.sources.find((s) => s.id === "contracts")!;
const chunks = contract.chunksPerDoc; // 17
const reps = SCALE_INDEX.replicas; // 3
const indexEntries = (chunks + chunks * SCALE_QUESTIONS.perChunk) * reps + 2 * chunks * reps; // 306

const X5 = [88, 264, 440, 616, 792] as const;
const ROW = { top: 70, mid: 210, bottom: 350 } as const;
const W = 160;

type Card = Omit<DiagramNode, "x" | "y" | "w">;

const top: Card[] = [
  { id: "source", label: "Source file", sub: "S3, all versions", icon: "file", tone: RAG_TONE.text, fill: "pastel" },
  { id: "chunks", label: "Chunk rows", sub: `doc_id, v${VERSION}`, icon: "chunk", tone: RAG_TONE.text, fill: "pastel" },
  {
    id: "enrich",
    label: "Enrichment",
    sub: "source chunk ids",
    icon: "file-text",
    tone: RAG_TONE.text,
    fill: "soft",
    step: 2,
  },
  {
    id: "vectors",
    label: "Vector index",
    sub: "doc_id payload",
    icon: "vector-index",
    tone: RAG_TONE.store,
    fill: "pastel",
    step: 2,
  },
  {
    id: "keyword",
    label: "Keywords",
    sub: "doc_id field",
    icon: "search",
    tone: RAG_TONE.keyword,
    fill: "pastel",
    step: 2,
  },
];

const bottom: Card[] = [
  {
    id: "caches",
    label: "Answer caches",
    sub: "cited chunk ids",
    icon: "cache",
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 3,
  },
  {
    id: "memory",
    label: "Memory",
    sub: "source chunk ids",
    icon: "history",
    tone: RAG_TONE.answer,
    fill: "soft",
    step: 3,
  },
  { id: "evals", label: "Eval sets", sub: "case → chunk ids", icon: "flask", tone: RAG_TONE.infra, step: 4 },
  { id: "logs", label: "Logs, traces", sub: "chunk id index", icon: "log", tone: RAG_TONE.infra, step: 3 },
  {
    id: "snapshots",
    label: "Snapshots",
    sub: "date, manifest",
    icon: "snapshot",
    tone: RAG_TONE.store,
    fill: "soft",
    step: 4,
  },
];

const nodes: DiagramNode[] = [
  ...top.map((c, i): DiagramNode => ({ ...c, x: X5[i], y: ROW.top, w: W })),
  ...bottom.map((c, i): DiagramNode => ({ ...c, x: X5[i], y: ROW.bottom, w: W })),
  {
    id: "lineage",
    label: "Lineage table",
    sub: "doc → every id",
    icon: "database",
    tone: RAG_TONE.store,
    accent: true,
    x: X5[2],
    y: ROW.mid,
    w: W,
  },
  {
    id: "deny",
    label: "Deny-list",
    sub: "in every filter",
    icon: "shield",
    tone: RAG_TONE.keyword,
    fill: "pastel",
    step: 5,
    x: 95,
    y: ROW.mid,
    w: W,
  },
  {
    id: "changelog",
    label: "Change log",
    sub: "keeps deletions",
    icon: "queue",
    tone: RAG_TONE.infra,
    fill: "soft",
    step: 5,
    x: X5[4],
    y: ROW.mid,
    w: W,
  },
];

const artefacts = [...top, ...bottom].map((c) => c.id);

// Steps 1-4: each artefact points back at the lineage table (the design; shown in the full view).
const lineage: DiagramEdge[] = artefacts.map((id) => ({ from: id, to: "lineage", dashed: true }));

// Step 6: the purge runs the other way, one delete by id per store (only on step 6).
const purge: DiagramEdge[] = artefacts.map((id, i) => ({
  from: "lineage",
  to: id,
  packet: true,
  delay: (i % 5) * 0.2,
  step: 6,
  until: 6,
}));

const spec: DiagramSpec = {
  title: "Lineage makes deletion one query: every artefact traced back to the document id",
  width: 880,
  height: 420,
  steps: [
    { title: `Ingest: the source file and ${chunks} chunk rows carry ${DOC_ID} and version ${VERSION}` },
    { title: `Index entries carry doc_id in their payload: ${indexEntries} across ${reps} replicas` },
    { title: "Serving copies record the chunk ids they used; the log is indexed by chunk id" },
    { title: "Offline copies too: evaluation cases name chunk ids, snapshots record their date" },
    { title: `Deletion is an event: the deny-list hides ${DOC_ID} within ${STOP_MINUTES} minutes` },
    { title: "Purge: one delete by id in each store, read from the lineage table" },
    { title: "Restore: the change log keeps every deletion and replays it before serving" },
  ],
  zones: [],
  nodes,
  edges: [
    ...lineage,
    { from: "changelog", to: "lineage", label: `delete ${DOC_ID}`, packet: true, step: 5 },
    { from: "lineage", to: "deny", label: "deny in minutes", packet: true, delay: 0.8, step: 5 },
    ...purge,
    { from: "changelog", to: "snapshots", label: "replay on restore", dashed: true, packet: true, step: 7 },
  ],
};

export default spec;
