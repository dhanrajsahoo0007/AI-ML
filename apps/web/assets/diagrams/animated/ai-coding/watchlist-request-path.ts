import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Watch-list API (Marquee): the layers one request passes through, top to bottom, and what each part touches.
// Rows follow App.handle: it builds the Request and Response, the router picks a route from the table, the
// middleware chain runs, a handler answers, and ListRepo is the only code that talks to the store. Columns are the
// reading pass and the four parts; step N reveals column N.
// This figure sits above the page's PremiumBreak, so it marks no bug. Part 3's column rings the layers no failing
// visible test points at (router, route table, middleware, the storage wrapper): where to look, never what is
// wrong. The coverage grid under Part 3 places the six bugs.
const LABEL_X = 56;
const LABEL_W = 214;
const COL_X = 286;
const COL_W = 122;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 34;
const ROW_GAP = 8;

const LAYERS = [
  { id: "caller", label: "tests/ and the replay" },
  { id: "app", label: "app.py: App.handle" },
  { id: "http", label: "http.py: Request, Response" },
  { id: "router", label: "router.py: Router.match" },
  { id: "routes", label: "routes.py: the route table" },
  { id: "mw", label: "middleware.py: the chain" },
  { id: "handlers", label: "handlers.py: Handlers" },
  { id: "catalogue", label: "catalogue.py: search" },
  { id: "repo", label: "storage.py: ListRepo" },
  { id: "store", label: "storage.py: MemoryStore" },
  { id: "checks", label: "checks/: the grader" },
] as const;

type LayerId = (typeof LAYERS)[number]["id"];

const COLUMNS: {
  id: string;
  title: string;
  tone: LayoutTone;
  cells: Partial<Record<LayerId, string>>;
  look?: LayerId[];
}[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      caller: "6 of 13 fail",
      app: "builds the chain",
      http: "one answer each",
      router: "matches a path",
      routes: "nine routes",
      mw: "three, in order",
      handlers: "nine handlers",
      catalogue: "24 titles",
      repo: "wraps the store",
      store: "JSON copies",
      checks: "not yet",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      caller: "run, read each",
      app: "trace one POST",
      handlers: "failures point here",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: {
      caller: "rerun each fix",
      handlers: "smallest fix each",
    },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: {
      caller: "a test per bug",
      router: "no failing test",
      routes: "no failing test",
      mw: "no failing test",
      repo: "no failing test",
    },
    look: ["router", "routes", "mw", "repo"],
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      caller: "a gather test",
      mw: "idempotency keys",
      handlers: "dedupe, lock",
      catalogue: "field=all",
      repo: "a lock per list",
      checks: "47, at minute 57",
    },
  },
];

const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);
const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);

const layerBoxes: LayoutShape[] = LAYERS.map((layer, i) => ({
  id: `layer-${layer.id}`,
  type: "box",
  x: LABEL_X,
  y: rowY(i),
  w: LABEL_W,
  h: ROW_H,
  label: layer.label,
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
  LAYERS.flatMap((layer, ri) => {
    const text = c.cells[layer.id];
    if (!text) return [];
    const shape: LayoutShape = {
      id: `${c.id}-${layer.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: c.tone,
      highlight: c.look?.includes(layer.id) ? true : undefined,
      step: ci + 1,
    };
    return [shape];
  })
);

// The request runs from App.handle (row 2) down to the store (row 10).
const PATH_TOP = rowY(1) + 6;
const PATH_BOTTOM = rowY(9) + ROW_H - 6;
const FOOT_Y = rowY(LAYERS.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Marquee: the layers one request passes, and what each part touches",
  width: 950,
  height: FOOT_Y + 92,
  steps: [
    { title: "Read first: one request, App.handle to the store", covers: "every layer, in order" },
    { title: "Part 1: run the tests and the replay, trace one POST", covers: "tests/, app.py, handlers.py" },
    { title: "Part 2: fix what the failing tests show", covers: "handlers.py" },
    { title: "Part 3: the layers no failing test points at", covers: "router, routes, middleware, ListRepo" },
    { title: "Part 4: idempotency, a lock per list, field=all", covers: "middleware, handlers, storage, search" },
  ],
  shapes: [
    {
      id: "head-layers",
      type: "text",
      x: LABEL_X,
      y: ROW_Y - 30,
      w: LABEL_W,
      h: 22,
      label: "Layer, in request order",
      tone: "neutral",
      step: 1,
    },
    {
      id: "path",
      type: "arrow",
      x: 34,
      y: PATH_TOP,
      w: 0,
      h: PATH_BOTTOM - PATH_TOP,
      tone: "neutral",
      step: 1,
    },
    ...layerBoxes,
    ...headers,
    ...cells,
    {
      id: "foot-path",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 872,
      h: 22,
      label: "The arrow follows one request: App.handle, the router, the middleware chain, a handler, then the store.",
      tone: "neutral",
      step: 1,
    },
    {
      id: "foot-look",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 872,
      h: 22,
      label: "No failing test points at the ringed layers. The brief says two of the six bugs have no failing test.",
      tone: "violet",
      step: 4,
    },
    {
      id: "foot-harden",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 56,
      w: 872,
      h: 22,
      label: "Part 4 adds one middleware, one lock per list and one search field. checks/ runs once, at the end.",
      tone: "teal",
      step: 5,
    },
  ],
};

export default spec;
