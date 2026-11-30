import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Library app: the layers one GET /books request passes through, and what each part touches.
// Rows run outside in: the front end, the router, the handler, the helpers it calls, the data, then the tests and
// DECISIONS.md. Columns are the reading pass and the four parts; step N reveals column N. This figure sits above the
// page's PremiumBreak, so the Part 3 column says where to look (the handler that builds the five numbers, and the
// ticket's two suspects), never what the two defects are. The pipeline figure under Part 3 draws them.
const LABEL_X = 20;
const LABEL_W = 210;
const COL_X = 246;
const COL_W = 116;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 34;
const ROW_GAP = 8;

const FILES = [
  { id: "fe", label: "Front end (not ours)" },
  { id: "app", label: "app.py: Library.handle" },
  { id: "api", label: "api.py: list_books" },
  { id: "web", label: "web.py: params, errors" },
  { id: "search", label: "search.py: LIB-204" },
  { id: "service", label: "service.py: rows, pages" },
  { id: "metrics", label: "metrics.py: summary" },
  { id: "models", label: "models.py: Loan, BookRow" },
  { id: "helpers", label: "config.py, textutil.py" },
  { id: "store", label: "store.py and data/" },
  { id: "tests", label: "tests/ and checks/" },
  { id: "decisions", label: "DECISIONS.md" },
] as const;

type FileId = (typeof FILES)[number]["id"];

const COLUMNS: {
  id: string;
  title: string;
  tone: LayoutTone;
  cells: Partial<Record<FileId, string>>;
  look?: FileId[];
}[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      fe: "renders as sent",
      app: "one route table",
      api: "order of steps",
      web: "blank is All",
      search: "a stub today",
      service: "vault hidden",
      metrics: "summary line",
      models: "LIB-158 note",
      helpers: "codes, fold()",
      store: "57 of 60 shown",
      tests: "5 of 17 error",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      web: "same error body",
      service: "keep the scope",
      helpers: "codes, not labels",
      decisions: "asked, assumed",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: {
      api: "before total",
      web: "ParamError",
      search: "Criteria, parse",
      helpers: "fold() reused",
      tests: "5 search tests",
    },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: {
      fe: "rule it out",
      api: "trace 5 numbers",
      metrics: "suspect: read",
      models: "suspect: read",
      tests: "12 still pass",
    },
    look: ["api"],
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      app: "mutant wraps it",
      api: "by hand, once",
      search: "unit tests",
      tests: "fixture, mutant",
    },
  },
];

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
    const shape: LayoutShape = {
      id: `${c.id}-${f.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: c.tone,
      highlight: c.look?.includes(f.id) ? true : undefined,
      step: ci + 1,
    };
    return [shape];
  })
);

const FOOT_Y = rowY(FILES.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Library app: the layers a request passes, and what each part touches",
  width: 880,
  height: FOOT_Y + 92,
  steps: [
    { title: "Read first: one GET /books request, outside in", covers: "router, handler, query layer" },
    { title: "Part 1: decisions from the request and the code", covers: "DECISIONS.md, no code" },
    { title: "Part 2: search and two dropdowns", covers: "search.py, list_books" },
    { title: "Part 3: LIB-212, where to look", covers: "the handler and the ticket's suspects" },
    { title: "Part 4: tests that enter through handle()", covers: "fixture and mutation check" },
  ],
  shapes: [
    {
      id: "head-files",
      type: "text",
      x: LABEL_X,
      y: ROW_Y - 30,
      w: LABEL_W,
      h: 22,
      label: "Layer, outside in",
      tone: "neutral",
      step: 1,
    },
    ...fileBoxes,
    ...headers,
    ...cells,
    {
      id: "foot-path",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 838,
      h: 22,
      label: "Rows 1 to 10 follow one GET /books request from the browser to the data files.",
      tone: "neutral",
      step: 1,
    },
    {
      id: "foot-look",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 838,
      h: 22,
      label:
        "LIB-212 has two causes on this path. The ticket names two suspects: read them, then trace all five numbers.",
      tone: "violet",
      step: 4,
    },
    {
      id: "foot-tests",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 56,
      w: 838,
      h: 22,
      label:
        "Part 4's tests enter where the front end does, through Library.handle, so the mutation check reaches them.",
      tone: "teal",
      step: 5,
    },
  ],
};

export default spec;
