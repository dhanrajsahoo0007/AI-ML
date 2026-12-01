import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// The relational system of record beside the indexes (page vector-search-at-scale, "Architecture"). Documents, chunks
// and access lists live in a relational database; the vector and keyword indexes are derived from it and can be
// rebuilt from it.
// Steps: 1 the system of record: ingestion writes documents, chunk rows and access lists in one transaction · 2 the
// write path: database first, then a change log, then the indexer updates both indexes · 3 the filter path: the
// search service takes the filter from the session; filter fields copied beside each vector, or an id list from SQL
// for narrow filters · 4 the rebuild path: a job reads every chunk row and builds a new index beside the live one,
// then swaps.
//
// Numbers (presets/rag-scale.ts): 10M documents, 64M chunk rows (SCALE_CORPUS). No external facts in this figure.
//
// Layout: three rows. Row 1 (y 70): ingestion, database, change log, indexer. Row 2 (y 250): rebuild job under the
// database, then the vector and keyword indexes inside the "derived" zone. Row 3 (y 420): user and search service.
// The indexer reaches the vector index down the corridor at x 700, clear of the zone's title tab.
// The id-list edge from the search service to the database runs up the corridor at x 200, left of the rebuild job.
// Tones: stores violet (the database is the accent), keyword index teal, the question orange, the rest neutral.

const R = { one: 70, two: 250, three: 420 } as const;
const X = [100, 330, 560, 790] as const;

const spec: DiagramSpec = {
  title: "The relational system of record and the indexes derived from it",
  width: 880,
  height: 470,
  steps: [
    {
      title: `System of record: ${SCALE_CORPUS.docs / 1e6}M documents, ${SCALE_CORPUS.chunks / 1e6}M chunk rows, access lists`,
    },
    { title: "Write path: the database commits first, then the indexes follow" },
    { title: "Filter path: fields beside each vector, or an id list from SQL" },
    { title: `Rebuild path: a new index from all ${SCALE_CORPUS.chunks / 1e6}M rows, then a swap` },
  ],
  zones: [
    {
      id: "derived",
      title: "Derived indexes",
      tone: RAG_TONE.store,
      x: 470,
      y: 195,
      w: 400,
      h: 108,
    },
  ],
  nodes: [
    {
      id: "ingest",
      label: "Ingestion",
      sub: "parse, chunk, enrich",
      icon: "pipeline",
      tone: RAG_TONE.infra,
      x: X[0],
      y: R.one,
      w: 180,
    },
    {
      id: "db",
      label: "Relational DB",
      sub: "docs, chunks, ACLs",
      icon: "database",
      tone: RAG_TONE.store,
      accent: true,
      x: X[1],
      y: R.one,
      w: 170,
    },
    {
      id: "log",
      label: "Change log",
      sub: "outbox, in order",
      icon: "log",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[2],
      y: R.one,
      w: 160,
    },
    {
      id: "indexer",
      label: "Indexer",
      sub: "embed, upsert",
      icon: "embedder",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[3],
      y: R.one,
      w: 160,
    },
    {
      id: "vector",
      label: "Vector index",
      sub: "vectors + filter fields",
      icon: "vector-index",
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 2,
      x: X[2],
      y: R.two,
      w: 170,
    },
    {
      id: "keyword",
      label: "Keyword index",
      sub: "same chunk ids",
      icon: "hash",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 2,
      x: X[3],
      y: R.two,
      w: 160,
    },
    {
      id: "user",
      label: "User",
      sub: "question + session",
      icon: "users",
      tone: RAG_TONE.query,
      step: 3,
      x: X[0],
      y: R.three,
      w: 160,
    },
    {
      id: "search",
      label: "Search service",
      sub: "filter from session",
      icon: "search",
      tone: RAG_TONE.infra,
      step: 3,
      x: X[1],
      y: R.three,
      w: 170,
    },
    {
      id: "rebuild",
      label: "Rebuild job",
      sub: `${SCALE_CORPUS.chunks / 1e6}M rows → v2, swap`,
      icon: "workers",
      tone: RAG_TONE.infra,
      step: 4,
      x: X[1],
      y: R.two,
      w: 190,
    },
  ],
  edges: [
    { from: "ingest", to: "db", packet: true },

    { from: "db", to: "log", packet: true, step: 2 },
    { from: "log", to: "indexer", packet: true, delay: 0.6, step: 2 },
    {
      from: "indexer",
      to: "vector",
      packet: true,
      delay: 1.2,
      step: 2,
      via: [
        [700, 150],
        [700, R.two],
      ],
    },
    { from: "indexer", to: "keyword", packet: true, delay: 1.2, step: 2 },

    { from: "user", to: "search", packet: true, step: 3 },
    { from: "search", to: "vector", label: "vector + filter", packet: true, delay: 0.6, step: 3 },
    {
      from: "search",
      to: "keyword",
      label: "terms + filter",
      packet: true,
      delay: 0.6,
      step: 3,
      via: [[X[3], R.three]],
    },
    {
      from: "search",
      to: "db",
      label: "id list",
      dashed: true,
      bidirectional: true,
      step: 3,
      via: [
        [290, 360],
        [200, 360],
        [200, 120],
        [262, 120],
      ],
    },

    { from: "db", to: "rebuild", label: "full scan", packet: true, step: 4 },
    { from: "rebuild", to: "vector", packet: true, delay: 0.6, step: 4 },
  ],
};

export default spec;
