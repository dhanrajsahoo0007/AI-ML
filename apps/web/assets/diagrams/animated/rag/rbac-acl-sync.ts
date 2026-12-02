import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// How permissions reach the chunks (page role-based-access-in-rag, "Technical mechanics"). The three source systems of
// the page's scenario each have their own permission model; a connector reads each document's text and ACL, a
// principal map turns source users and groups into the identity provider's ids, the database (system of record) stores one ACL row
// per document version, and the indexer copies the principals onto every chunk. At query time a separate path, the
// directory, gives the query service the asking user's groups, and the filter is built from them. Static (no steps).
//
// Local constants (ILLUSTRATIVE; the page's scenario, same values as rbac-candidates.ts):
// - The three documents and their chunk counts come from SCALE_CORPUS.sources: the board memo is an office document
//   (5 chunks), the deal model a spreadsheet (6), the press policy a wiki page (5): 16 chunks in all.
// - ACL version "v12" is a label for the document's current ACL row.
// Working: 5 + 6 + 5 = 16 chunks carry these three ACLs.
//
// Layout (880 × 390): five columns 180 apart from x 80, cards 150 wide; sources in column 1 at y 70 / 190 / 310; the
// write path along y 190 (connector → principal map → system of record → index); the query path along y 320
// (directory → query service ← user) with the filter rising to the index. Tones (three plus neutral): sources blue,
// principal map and query service teal (the filter), system of record and index violet; connector, directory and user
// neutral. Facts in the labels (Drive folders, SharePoint sites, Confluence spaces) checked on the page's sources.

const X = [80, 260, 440, 620, 800] as const;
const W = 150;

const chunksOf = (id: string) => SCALE_CORPUS.sources.find((s) => s.id === id)!.chunksPerDoc;
const CHUNKS = chunksOf("office") + chunksOf("sheets") + chunksOf("office"); // memo 5 + model 6 + policy 5 = 16

const spec: DiagramSpec = {
  title: "From source permissions to a filter: the ACL path",
  width: 880,
  height: 390,
  zones: [],
  nodes: [
    {
      id: "sharepoint",
      label: "SharePoint",
      sub: "site: board, exec",
      icon: "folder",
      tone: RAG_TONE.text,
      x: X[0],
      y: 70,
      w: W,
    },
    {
      id: "drive",
      label: "Google Drive",
      sub: "folder + 1 user",
      icon: "folder-share",
      tone: RAG_TONE.text,
      x: X[0],
      y: 190,
      w: W,
    },
    {
      id: "confluence",
      label: "Confluence",
      sub: "space: all staff",
      icon: "file",
      tone: RAG_TONE.text,
      x: X[0],
      y: 310,
      w: W,
    },
    {
      id: "connector",
      label: "Connector",
      sub: "text + ACL",
      icon: "pipeline",
      tone: RAG_TONE.infra,
      x: X[1],
      y: 190,
      w: W,
    },
    {
      id: "map",
      label: "Principal map",
      sub: "source → IdP ids",
      icon: "key",
      tone: RAG_TONE.keyword,
      x: X[2],
      y: 190,
      w: W,
    },
    {
      id: "sor",
      label: "Database",
      sub: "docs + ACL rows",
      icon: "database",
      tone: RAG_TONE.store,
      x: X[3],
      y: 190,
      w: W,
    },
    {
      id: "index",
      label: "Index",
      sub: "ACL per chunk",
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      x: X[4],
      y: 190,
      w: W,
    },
    {
      id: "directory",
      label: "Directory",
      sub: "group members",
      icon: "registry",
      tone: RAG_TONE.infra,
      x: X[2],
      y: 320,
      w: W,
    },
    {
      id: "query",
      label: "Query service",
      sub: "builds the filter",
      icon: "policy",
      tone: RAG_TONE.keyword,
      x: X[3],
      y: 320,
      w: W,
    },
    { id: "user", label: "User", sub: "signed in", icon: "users", tone: RAG_TONE.infra, x: X[4], y: 320, w: W },
  ],
  edges: [
    // Write path
    { from: "sharepoint", to: "connector", packet: true },
    { from: "drive", to: "connector", packet: true, delay: 0.3 },
    { from: "confluence", to: "connector", packet: true, delay: 0.6 },
    { from: "connector", to: "map", packet: true, delay: 1 },
    { from: "map", to: "sor", packet: true, delay: 1.5 },
    {
      from: "sor",
      to: "index",
      label: `ACL v12 → ${CHUNKS} chunks`,
      packet: true,
      delay: 2,
      via: [
        [X[3], 100],
        [X[4], 100],
      ],
    },
    { from: "directory", to: "map", label: "group ids", dashed: true },

    // Query path
    { from: "user", to: "query", packet: true },
    { from: "directory", to: "query", packet: true, delay: 0.4 },
    { from: "query", to: "index", label: "filter", packet: true, delay: 0.8 },
  ],
};

export default spec;
