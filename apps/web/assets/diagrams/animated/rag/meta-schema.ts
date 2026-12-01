import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_ENRICH, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// One chunk of the archive and its metadata in five groups (page metadata-extraction-and-enrichment, "Core
// concepts"). Each field is tagged by where it comes from: free (the source system or the parser already knows it),
// extracted (rules or a small model) or generated (an LLM writes it).
//
// Bytes next to each vector (illustrative split of the preset's 200 B budget, SCALE_INDEX.bytes.metadata):
//   identity  doc id 8 + chunk id 8 + version 4 + content hash 32 (SHA-256)          = 52 B
//   structure source 1 + type 1 + section path id 8 + page 2 + language 2           = 14 B
//   time      created 8 + modified 8 + effective date 8                             = 24 B
//   access    tenant 4 + up to 8 allowed group ids × 8                              = 68 B
//   enrichment up to 5 entity ids × 8 + topic 2                                     = 42 B
//   total 52 + 14 + 24 + 68 + 42 = 200 B; × 64M chunks = 12.8 GB (SCALE_INDEX.metadataGB).
// The summary, keywords and questions are text (SCALE_ENRICH.outputTokens = 60 tokens a chunk): they live in the
// keyword index, the vector index and the relational store, not in the 200 B beside the vector.
// Steps: 1 the chunk and its identity · 2 structure and time · 3 access (never generated) · 4 enrichment and the total.
//
// Geometry (860 × 410): the chunk and the legend in a 230-wide column at x 20; group names (two lines: name, what
// uses it) at x 262, 125 wide; field cells from x 395 (widths from the label, 6 apart); bytes at x 780. Rows 58 apart
// from y 50. Tones (three plus neutral): the chunk blue, extracted fields teal (filters), generated fields green (the
// LLM), free fields neutral. "allowed groups" is the one highlight. No external facts in this figure.

type Origin = "free" | "extracted" | "generated";
const ORIGIN: Record<Origin, { tone: (typeof RAG_TONE)[keyof typeof RAG_TONE]; fill: "soft" | "pastel" }> = {
  free: { tone: RAG_TONE.infra, fill: "soft" },
  extracted: { tone: RAG_TONE.keyword, fill: "pastel" },
  generated: { tone: RAG_TONE.answer, fill: "pastel" },
};

const GROUPS: { id: string; name: string; use: string; bytes: number; step: number; fields: [string, Origin][] }[] = [
  {
    id: "id",
    name: "Identity",
    use: "updates, citations",
    bytes: 8 + 8 + 4 + 32,
    step: 1,
    fields: [
      ["doc id", "free"],
      ["chunk id", "free"],
      ["version", "free"],
      ["content hash", "free"],
    ],
  },
  {
    id: "struct",
    name: "Structure",
    use: "filters, citations",
    bytes: 1 + 1 + 8 + 2 + 2,
    step: 2,
    fields: [
      ["source", "free"],
      ["page", "free"],
      ["doc type", "extracted"],
      ["section path", "extracted"],
      ["language", "extracted"],
    ],
  },
  {
    id: "time",
    name: "Time",
    use: "filters, freshness",
    bytes: 8 + 8 + 8,
    step: 2,
    fields: [
      ["created", "free"],
      ["modified", "free"],
      ["effective date", "extracted"],
    ],
  },
  {
    id: "access",
    name: "Access",
    use: "permission filter",
    bytes: 4 + 8 * 8,
    step: 3,
    fields: [
      ["tenant", "free"],
      ["allowed groups", "free"],
    ],
  },
  {
    id: "enrich",
    name: "Enrichment",
    use: "search, filters",
    bytes: 5 * 8 + 2,
    step: 4,
    fields: [
      ["parties", "extracted"],
      ["summary", "generated"],
      ["keywords", "generated"],
      ["3 questions", "generated"],
    ],
  },
];
const totalBytes = GROUPS.reduce((s, g) => s + g.bytes, 0); // 200 = SCALE_INDEX.bytes.metadata
if (totalBytes !== SCALE_INDEX.bytes.metadata) throw new Error(`meta-schema: ${totalBytes} B ≠ the preset's budget`);

const ROW = { y: 50, h: 40, pitch: 58 } as const;
const rowY = (i: number) => ROW.y + i * ROW.pitch;
const CELLS_X = 395;
/** Cell width for a 13 px semibold label: about 7.4 units a character plus padding. */
const cellW = (label: string) => Math.round(label.length * 7.4 + 16);

const rows: LayoutShape[] = GROUPS.flatMap((g, i): LayoutShape[] => {
  const y = rowY(i);
  let x = CELLS_X;
  const cells = g.fields.map(([label, origin], j): LayoutShape => {
    const w = cellW(label);
    const cell: LayoutShape = {
      id: `${g.id}-${j}`,
      type: "cell",
      x,
      y,
      w,
      h: ROW.h,
      label,
      tone: ORIGIN[origin].tone,
      fill: ORIGIN[origin].fill,
      highlight: label === "allowed groups" ? true : undefined,
      quiet: j > 0 ? true : undefined,
      step: g.step,
    };
    x += w + 6;
    return cell;
  });
  return [
    {
      id: `${g.id}-name`,
      type: "text",
      x: 262,
      y: y + 1,
      w: 125,
      h: 38,
      label: `${g.name}\n${g.use}`,
      tone: RAG_TONE.infra,
      step: g.step,
    },
    ...cells,
    {
      id: `${g.id}-bytes`,
      type: "text",
      x: 780,
      y: y + 10,
      w: 60,
      h: 20,
      label: `${g.bytes} B`,
      tone: RAG_TONE.infra,
      step: g.step,
    },
  ];
});

const LEGEND: [Origin, string][] = [
  ["free", "source or parser"],
  ["extracted", "rules, small models"],
  ["generated", "an LLM"],
];
const legend: LayoutShape[] = LEGEND.flatMap(([origin, how], i): LayoutShape[] => [
  {
    id: `lg-${origin}`,
    type: "cell",
    x: 20,
    y: 200 + i * 38,
    w: 96,
    h: 28,
    label: origin,
    tone: ORIGIN[origin].tone,
    fill: ORIGIN[origin].fill,
    quiet: true,
    step: 1,
  },
  {
    id: `lg-${origin}-how`,
    type: "text",
    x: 122,
    y: 204 + i * 38,
    w: 132,
    h: 20,
    label: how,
    tone: RAG_TONE.infra,
    step: 1,
  },
]);

const spec: LayoutSpec = {
  kind: "layout",
  title: "One chunk's metadata in five groups",
  width: 860,
  height: rowY(5) + 64,
  steps: [
    { title: `Identity: which document, which version, has the text changed (${GROUPS[0].bytes} B)` },
    { title: "Structure and time: mostly free, a few fields extracted" },
    { title: "Access: copied from the source system, never written by a model" },
    {
      title: `Enrichment, and the total: ${totalBytes} B × ${SCALE_CORPUS.chunks / 1e6}M = ${SCALE_INDEX.metadataGB.toFixed(1)} GB`,
    },
  ],
  shapes: [
    {
      id: "chunk",
      type: "box",
      x: 20,
      y: ROW.y,
      w: 230,
      h: 120,
      label: "Clause 14.2: either party\nmay end this agreement\non 90 days' written notice.",
      sub: "chunk 9 of 17, one contract",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 1,
    },
    ...legend,
    ...rows,
    {
      id: "total",
      type: "text",
      x: 20,
      y: rowY(5) + 2,
      w: 820,
      h: 40,
      label: `Beside each vector: ${GROUPS.map((g) => g.bytes).join(" + ")} = ${totalBytes} B, × ${fmt(SCALE_CORPUS.chunks)} chunks = ${SCALE_INDEX.metadataGB.toFixed(1)} GB.\nThe ${SCALE_ENRICH.outputTokens} tokens of summary, keywords and questions live in the keyword index, vector index and database.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
