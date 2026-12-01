import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// Table structure recovery (page document-parsing-and-layout, "Core concepts"). A price table on a scanned contract
// page goes from pixels to cells to rows that carry their header, and leaves the parser as one Table element.
// Steps: 1 the table as pixels: OCR can read the words but not which header each number belongs to · 2 structure
// recognition finds the cells, including "Plan" spanning two header rows and "Price (USD)" spanning two columns ·
// 3 each data row is read with its full header path ("Price (USD) / Monthly") · 4 the parser hands the chunker one
// Table element (HTML with header cells, page and table number); TEDS against a hand-labelled sample scores it.
//
// Geometry: three groups side by side (pixels x 20, cells x 290, rows x 580), then a band under them for step 4. The
// cell grid is 3 columns of 78 with 4-unit gaps from x 302, and 5 rows of 26 with 4-unit gaps from y 56. Tones (two
// plus neutral): the image neutral, cells and rows blue (document content), the element's metadata and the score teal.
// The merged header cell is the one highlight. Plan names and prices are invented.
// Facts: TEDS (Tree-Edit-Distance-based Similarity) is from Zhong, ShafieiBavani and Jimeno Yepes, "Image-based
// table recognition: data, model, and evaluation" (arXiv:1911.10683, checked 2026-12-01).

const PLANS = [
  { id: "basic", name: "Basic", monthly: 12, yearly: 120 },
  { id: "pro", name: "Pro", monthly: 30, yearly: 300 },
  { id: "team", name: "Team", monthly: 80, yearly: 800 },
] as const;

const GRID = { x: 302, y: 56, colW: 78, rowH: 26, gap: 4 } as const;
const colX = (c: number) => GRID.x + c * (GRID.colW + GRID.gap);
const rowY = (r: number) => GRID.y + r * (GRID.rowH + GRID.gap);
const span = (n: number, size: number) => n * size + (n - 1) * GRID.gap;

// Step 1: the scanned table. Words at their printed positions inside one image box, with no structure.
const SCAN = { x: 36, y: 56, w: 218, h: 150 } as const;
const printed = (id: string, label: string, x: number, r: number): LayoutShape => ({
  id: `s-${id}`,
  type: "text",
  x,
  y: rowY(r) + 3,
  w: 70,
  h: 20,
  label,
  tone: RAG_TONE.infra,
});
const pixels: LayoutShape[] = [
  {
    id: "scan",
    type: "box",
    x: SCAN.x,
    y: SCAN.y,
    w: SCAN.w,
    h: SCAN.h,
    tone: RAG_TONE.infra,
    fill: "soft",
  },
  printed("plan", "Plan", 42, 0),
  printed("price", "Price (USD)", 140, 0),
  printed("monthly", "Monthly", 112, 1),
  printed("yearly", "Yearly", 180, 1),
  ...PLANS.flatMap((p, i): LayoutShape[] => [
    printed(`${p.id}-n`, p.name, 42, i + 2),
    printed(`${p.id}-m`, String(p.monthly), 112, i + 2),
    printed(`${p.id}-y`, String(p.yearly), 180, i + 2),
  ]),
];

// Step 2: detected cells, with the two merged header cells.
const cell = (id: string, label: string, c: number, r: number, cols = 1, rows = 1, extra: Partial<LayoutShape> = {}) =>
  ({
    id: `c-${id}`,
    type: "cell",
    x: colX(c),
    y: rowY(r),
    w: span(cols, GRID.colW),
    h: span(rows, GRID.rowH),
    label,
    tone: RAG_TONE.text,
    quiet: true,
    step: 2,
    ...extra,
  }) satisfies LayoutShape;
const cells: LayoutShape[] = [
  cell("plan", "Plan", 0, 0, 1, 2, { fill: "pastel" }),
  cell("price", "Price (USD)", 1, 0, 2, 1, { fill: "pastel", highlight: true, quiet: undefined }),
  cell("monthly", "Monthly", 1, 1, 1, 1, { fill: "pastel" }),
  cell("yearly", "Yearly", 2, 1, 1, 1, { fill: "pastel" }),
  ...PLANS.flatMap((p, i): LayoutShape[] => [
    cell(`${p.id}-n`, p.name, 0, i + 2),
    cell(`${p.id}-m`, String(p.monthly), 1, i + 2),
    cell(`${p.id}-y`, String(p.yearly), 2, i + 2),
  ]),
];

// Step 3: one row per record, each value with its header path.
const ROW = { x: 592, w: 236, h: 42, gap: 8, y: 56 } as const;
const rows: LayoutShape[] = PLANS.map((p, i): LayoutShape => ({
  id: `r-${p.id}`,
  type: "box",
  x: ROW.x,
  y: ROW.y + i * (ROW.h + ROW.gap),
  w: ROW.w,
  h: ROW.h,
  label: `Plan: ${p.name}`,
  sub: `Price (USD) Monthly ${p.monthly} · Yearly ${p.yearly}`,
  tone: RAG_TONE.text,
  fill: "pastel",
  quiet: i > 0,
  step: 3,
}));

// Step 4: what leaves the parser, and how it is scored.
const BAND = { y: 250, h: 52 } as const;
const handoff: LayoutShape[] = [
  {
    id: "element",
    type: "box",
    x: 290,
    y: BAND.y,
    w: 270,
    h: BAND.h,
    label: "One Table element",
    sub: "HTML with header cells, page 7",
    tone: RAG_TONE.text,
    fill: "pastel",
    step: 4,
  },
  {
    id: "teds",
    type: "cell",
    x: 580,
    y: BAND.y,
    w: 260,
    h: BAND.h,
    label: "TEDS on a labelled sample",
    sub: "scores structure and cell text",
    tone: RAG_TONE.keyword,
    step: 4,
  },
  {
    id: "chunker",
    type: "text",
    x: 20,
    y: BAND.y + 6,
    w: 250,
    h: 40,
    label: "To the chunker:\nkept whole, rows with header",
    tone: RAG_TONE.infra,
    step: 4,
  },
];

const arrows: LayoutShape[] = [
  { id: "a-detect", type: "arrow", x: 0, y: 0, from: "scan", to: "c-plan", step: 2 },
  { id: "a-rows", type: "arrow", x: 0, y: 0, from: "c-price", to: "r-basic", step: 3 },
  {
    id: "a-element",
    type: "arrow",
    x: 0,
    y: 0,
    from: "r-team",
    to: "element",
    via: [
      [710, 236],
      [425, 236],
    ],
    step: 4,
  },
  { id: "a-chunker", type: "arrow", x: 0, y: 0, from: "element", to: "chunker", step: 4 },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Table structure recovery: pixels to rows with their header",
  width: 860,
  height: 316,
  steps: [
    { title: "The table as pixels: words without structure" },
    { title: "Structure recognition finds the cells, merged headers included" },
    { title: "Each row is read with its full header" },
    { title: "One table element goes to the chunker, scored by TEDS" },
  ],
  groups: [
    { id: "g-pixels", title: "Table as pixels", tone: RAG_TONE.infra, x: 20, y: 28, w: 250, h: 196 },
    { id: "g-cells", title: "Detected cells", tone: RAG_TONE.infra, x: 290, y: 28, w: 270, h: 196 },
    { id: "g-rows", title: "Rows with their header", tone: RAG_TONE.infra, x: 580, y: 28, w: 260, h: 196 },
  ],
  shapes: [...pixels, ...cells, ...rows, ...handoff, ...arrows],
};

export default spec;
