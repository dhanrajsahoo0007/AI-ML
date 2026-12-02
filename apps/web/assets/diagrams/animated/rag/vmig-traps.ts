import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// One question run against the old store (pgvector in PostgreSQL) and the new one (Qdrant) with the filter translated
// word for word (page rag-scenario-vector-store-migration, "Core concepts: what must match"). The vector search is the
// same in both; the differences come from filter semantics and score scales.
// Steps: 1 the query and five chunks, old results, A and D agree · 2 case (citext vs exact match) drops E · 3 arrays
// (Qdrant `except` on an array) leaks C · 4 a missing value (SQL null comparison vs must_not) admits B · 5 one answer
// gate on three score scales.
//
// Local constants (ILLUSTRATIVE): five chunks, their fields and cosine distances 0.21 to 0.31; the gate distance ≤ 0.35.
// Score conversions, computed below from the gate:
// - pgvector `<=>` is cosine distance; cosine similarity = 1 − distance, so 1 − 0.35 = 0.65 (Qdrant's Cosine score).
// - Elasticsearch cosine `_score` = (1 + cosine) ÷ 2 = (1 + 0.65) ÷ 2 = 0.825.
// All three are linear in the distance d (similarity 1 − d, _score 1 − d ÷ 2), so one x position serves all three axes.
//
// Facts checked 2026-12-02:
// - citext "internally calls lower when comparing values" (postgresql.org/docs/current/citext.html).
// - Qdrant match "checks if the stored value equals the given one"; match except on an array needs "at least one value
//   not matching any of the given values"; must_not "becomes true if none of the conditions listed inside must_not is
//   satisfied" (qdrant.tech/documentation/concepts/filtering/).
// - PostgreSQL: comparison operators "yield null ... when either input is null" (functions-comparison.html); && is
//   overlap, "have any elements in common" (functions-array.html).
// - pgvector `<=>` cosine distance, "use 1 - cosine distance" for similarity (github.com/pgvector/pgvector).
// - Elasticsearch cosine _score "(1 + cosine(query, vector)) / 2" (elastic.co dense-vector reference).
//
// Geometry: table columns at x 20 (chunk, 200) | 226 (department, 90) | 322 (groups, 150) | 478 (status, 100) |
// 584 (distance, 70) | 660 (old store, 100) | 766 (new store, 100); rows 32 tall every 40 from y 84. Rule lines for steps
// 2 to 4 under the table; the score band below on one axis per engine from x 240, 600 wide for distance 0 to 1.
// Tones (four plus neutral): chunks blue (text), filter fields teal (keyword), distances and scores lime (rank), a
// result that differs from the old store red (failure); results that agree neutral. The leaked chunk is the highlight.

const GATE = 0.35;
const similarityGate = 1 - GATE; // 0.65
const esGate = (1 + similarityGate) / 2; // 0.825

type Row = {
  id: string;
  name: string;
  dept: string;
  groups: string;
  status: string;
  d: number;
  oldIn: boolean;
  newIn: boolean;
  step: number;
};

// step = when the new store's result for this row appears.
const ROWS: Row[] = [
  {
    id: "a",
    name: "A  Supplier notice periods",
    dept: "Legal",
    groups: "legal",
    status: "current",
    d: 0.21,
    oldIn: true,
    newIn: true,
    step: 1,
  },
  {
    id: "b",
    name: "B  Termination clauses",
    dept: "Legal",
    groups: "legal",
    status: "(missing)",
    d: 0.24,
    oldIn: false,
    newIn: true,
    step: 4,
  },
  {
    id: "c",
    name: "C  Contractor onboarding",
    dept: "Legal",
    groups: "legal, contractors",
    status: "current",
    d: 0.27,
    oldIn: false,
    newIn: true,
    step: 3,
  },
  {
    id: "d",
    name: "D  Notice policy, 2019",
    dept: "Legal",
    groups: "legal",
    status: "superseded",
    d: 0.29,
    oldIn: false,
    newIn: false,
    step: 1,
  },
  {
    id: "e",
    name: "E  Supplier payment terms",
    dept: "LEGAL",
    groups: "legal, finance",
    status: "current",
    d: 0.31,
    oldIn: true,
    newIn: false,
    step: 2,
  },
];

const COLS = {
  chunk: { x: 20, w: 200 },
  dept: { x: 226, w: 90 },
  groups: { x: 322, w: 150 },
  status: { x: 478, w: 100 },
  dist: { x: 584, w: 70 },
  old: { x: 660, w: 100 },
  neu: { x: 766, w: 100 },
} as const;
const ROW_TOP = 84;
const ROW_PITCH = 40;
const ROW_H = 32;
const rowY = (i: number) => ROW_TOP + i * ROW_PITCH;

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  step: number,
  tone?: LayoutTone,
  quiet?: boolean
): LayoutShape => ({
  id,
  type: "text",
  x,
  y,
  w,
  h: 20,
  label,
  tone: tone ?? RAG_TONE.infra,
  step,
  quiet,
});

const cell = (
  id: string,
  col: { x: number; w: number },
  y: number,
  label: string,
  tone: LayoutTone,
  step: number,
  extra: Partial<LayoutShape> = {}
): LayoutShape => ({ id, type: "cell", x: col.x, y, w: col.w, h: ROW_H, label, tone, fill: "soft", step, ...extra });

const query = text(
  "query",
  20,
  14,
  846,
  `department = 'Legal' (citext) · not shared with contractors · status ≠ superseded · distance ≤ ${GATE}`,
  1
);

const headers: LayoutShape[] = (
  [
    ["chunk", "Chunk"],
    ["dept", "department"],
    ["groups", "groups"],
    ["status", "status"],
    ["dist", "distance"],
    ["old", "Old store"],
    ["neu", "New store"],
  ] as const
).map(([k, label]) => text(`h-${k}`, COLS[k].x, 52, COLS[k].w, label, 1));

const result = (inn: boolean) => (inn ? "returned" : "filtered out");

const table: LayoutShape[] = ROWS.flatMap((r, i): LayoutShape[] => {
  const y = rowY(i);
  const differs = r.oldIn !== r.newIn;
  return [
    cell(`${r.id}-name`, COLS.chunk, y, r.name, RAG_TONE.text, 1),
    cell(`${r.id}-dept`, COLS.dept, y, r.dept, RAG_TONE.keyword, 1),
    cell(`${r.id}-groups`, COLS.groups, y, r.groups, RAG_TONE.keyword, 1),
    cell(`${r.id}-status`, COLS.status, y, r.status, RAG_TONE.keyword, 1),
    cell(`${r.id}-dist`, COLS.dist, y, r.d.toFixed(2), RAG_TONE.rank, 1),
    cell(`${r.id}-old`, COLS.old, y, result(r.oldIn), RAG_TONE.infra, 1),
    cell(
      `${r.id}-new`,
      COLS.neu,
      y,
      result(r.newIn),
      differs ? RAG_TONE.failure : RAG_TONE.infra,
      r.step,
      differs ? { fill: "pastel", highlight: r.id === "c" ? true : undefined } : {}
    ),
  ];
});

const RULE_TOP = rowY(ROWS.length - 1) + ROW_H + 16;
const rules: LayoutShape[] = [
  text(
    "rule-case",
    20,
    RULE_TOP,
    846,
    "Case: citext compares in lower case; Qdrant's match is exact, so LEGAL ≠ Legal",
    2
  ),
  text(
    "rule-array",
    20,
    RULE_TOP + 30,
    846,
    "Arrays: SQL wants no group in common; Qdrant's except needs one value outside the list",
    3
  ),
  text(
    "rule-null",
    20,
    RULE_TOP + 60,
    846,
    "Missing: SQL's status <> 'superseded' is null for B; Qdrant's must_not is true for it",
    4
  ),
];

// Step 5: the score band.
const BAND_TOP = RULE_TOP + 104;
const AX = { x: 240, w: 600 } as const;
const dx = (d: number) => Math.round(AX.x + d * AX.w);
const AXES = [
  { id: "pg", name: "pgvector <=> distance", val: (d: number) => d, gate: `≤ ${GATE}` },
  { id: "qd", name: "Qdrant Cosine score", val: (d: number) => 1 - d, gate: `≥ ${similarityGate.toFixed(2)}` },
  { id: "es", name: "Elasticsearch _score", val: (d: number) => 1 - d / 2, gate: `≥ ${esGate.toFixed(3)}` },
] as const;
const AXIS_PITCH = 52;
const axisY = (i: number) => BAND_TOP + 50 + i * AXIS_PITCH;
const TICKS = [0, 0.25, 0.5, 0.75, 1] as const;
const tickLabel = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1_000) / 1_000));

const band: LayoutShape[] = [
  text("band-head", AX.x - 10, BAND_TOP, 620, "One gate on three scales (left is the better match)", 5),
  ...AXES.flatMap((a, i): LayoutShape[] => {
    const y = axisY(i);
    return [
      text(`${a.id}-name`, 20, y - 10, 210, a.name, 5, RAG_TONE.rank, true),
      {
        id: `${a.id}-axis`,
        type: "path",
        x: 0,
        y: 0,
        points: [
          [AX.x, y],
          [AX.x + AX.w, y],
        ],
        tone: RAG_TONE.rank,
        step: 5,
        quiet: true,
      },
      ...TICKS.flatMap((t): LayoutShape[] => [
        {
          id: `${a.id}-t${t}`,
          type: "path",
          x: 0,
          y: 0,
          points: [
            [dx(t), y - 4],
            [dx(t), y + 4],
          ],
          step: 5,
          quiet: true,
        },
        text(`${a.id}-tl${t}`, dx(t) - 30, y + 6, 60, tickLabel(a.val(t)), 5, undefined, true),
      ]),
      text(`${a.id}-gate`, dx(GATE) + 6, y - 24, 80, a.gate, 5, RAG_TONE.rank, true),
    ];
  }),
  {
    id: "gate-line",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [dx(GATE), axisY(0) - 12],
      [dx(GATE), axisY(AXES.length - 1) + 8],
    ],
    dashed: true,
    tone: RAG_TONE.rank,
    step: 5,
    quiet: true,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "One question on two stores: filter semantics and score scales that differ without an error",
  width: 880,
  height: axisY(AXES.length - 1) + 34,
  steps: [
    { title: "One question, five chunks: the old store returns A and E; A and D agree" },
    { title: "Case: E says LEGAL, and the new store drops it" },
    { title: "Arrays: C is shared with contractors, and the new store returns it" },
    { title: "Missing value: B has no status, and only the new store returns it" },
    {
      title: `Scores: distance ≤ ${GATE} is similarity ≥ ${similarityGate.toFixed(2)} and _score ≥ ${esGate.toFixed(3)}`,
    },
  ],
  shapes: [query, ...headers, ...table, ...rules, ...band],
};

export default spec;
