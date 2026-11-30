import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Cursor query round: which starter files each part sends you to. Rows are files, columns are the reading pass and
// the four parts; step N reveals column N. The figure sits above the page's premium break, so the reading column
// names functions to read, never the bugs. The two highlighted cells are where reading finds what the tests only hint
// at (RK-41 in cursor.py, the export's paging in statements.py).
const LABEL_X = 20;
const LABEL_W = 200;
const COL_X = 236;
const COL_W = 116;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 34;
const ROW_GAP = 8;

const FILES = [
  { id: "readme", label: "README.md" },
  { id: "desc", label: "PR_DESCRIPTION.md" },
  { id: "cursor", label: "rowkit/cursor.py" },
  { id: "query", label: "rowkit/query.py" },
  { id: "pages", label: "rowkit/pages.py" },
  { id: "snapshot", label: "rowkit/snapshot.py" },
  { id: "table", label: "rowkit/table.py" },
  { id: "statements", label: "rowkit/statements.py" },
  { id: "tests", label: "tests/ and your tests" },
  { id: "docs", label: "REVIEW.md, INCIDENT.md" },
] as const;

type FileId = (typeof FILES)[number]["id"];

const COLUMNS: { id: string; title: string; tone: LayoutTone; cells: Partial<Record<FileId, string>> }[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      readme: "the contract",
      desc: "list the claims",
      cursor: "peek, fetch_one",
      query: "cursor()",
      pages: "token format",
      table: "update()",
      statements: "how it pages",
      tests: "run them",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: { cursor: "RK-41, docstring", tests: "a 3-row trace" },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: { query: "order_by, limit", pages: "keyset tokens", tests: "tie tests" },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: {
      desc: "test each claim",
      cursor: "resume_token",
      query: "resume path",
      snapshot: "the PR's core",
      tests: "one per claim",
      docs: "REVIEW.md",
    },
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: { statements: "INC-2291", tests: "between pages", docs: "INCIDENT.md" },
  },
];

const HIGHLIGHT = new Set(["read-cursor", "read-statements"]);

const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);
const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);

const fileBoxes: LayoutShape[] = FILES.map((f, i) => ({
  id: `file-${f.id}`,
  type: "box",
  x: LABEL_X,
  y: rowY(i),
  w: LABEL_W,
  h: ROW_H,
  label: f.label,
  tone: "neutral",
  step: 1,
}));

const headers: LayoutShape[] = COLUMNS.map((c, i) => ({
  id: `head-${c.id}`,
  type: "text",
  x: colX(i),
  y: ROW_Y - 30,
  w: COL_W,
  h: 22,
  label: c.title,
  tone: c.tone,
  step: i + 1,
}));

const cells: LayoutShape[] = COLUMNS.flatMap((c, ci) =>
  FILES.flatMap((f, ri) => {
    const text = c.cells[f.id];
    if (!text) return [];
    const id = `${c.id}-${f.id}`;
    const shape: LayoutShape = {
      id,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: c.tone,
      highlight: HIGHLIGHT.has(id) ? true : undefined,
      step: ci + 1,
    };
    return [shape];
  })
);

const FOOT_Y = rowY(FILES.length) + 4;
const WIDTH = colX(COLUMNS.length) + 12;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Cursor query round: which files each part touches",
  width: WIDTH,
  height: FOOT_Y + 64,
  steps: [
    { title: "Read first: the contract, the claims, the paging code", covers: "README, cursor.py, statements.py" },
    { title: "Part 1: RK-41, a loop over a cursor", covers: "cursor.py" },
    { title: "Part 2: order, limit and keyset tokens", covers: "query.py, pages.py" },
    { title: "Part 3: review the AI-written PR #57", covers: "snapshot.py, query.py, cursor.py" },
    { title: "Part 4: incident INC-2291", covers: "statements.py" },
  ],
  shapes: [
    {
      id: "head-files",
      type: "text",
      x: LABEL_X,
      y: ROW_Y - 30,
      w: LABEL_W,
      h: 22,
      label: "Starter file",
      tone: "neutral",
      step: 1,
    },
    ...fileBoxes,
    ...headers,
    ...cells,
    {
      id: "foot-read",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: WIDTH - 40,
      h: 22,
      label: "Ringed: where reading two functions side by side finds what the failing tests only hint at.",
      tone: "neutral",
      step: 1,
    },
    {
      id: "foot-p4",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: WIDTH - 40,
      h: 22,
      label: "Part 4 starts in a file no earlier part needed. cursor.py and query.py change in three parts.",
      tone: "teal",
      step: 5,
    },
  ],
};

export default spec;
