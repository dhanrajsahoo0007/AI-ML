import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// What the 13 visible tests check, path by path, in request order, and where the six planted bugs sit.
// A cell is filled when at least one test in that group sends a request down that path and asserts on the answer.
// Groups, on the starter: the 3 failing tests in tests/test_api.py (an added title shows up, cannot add to someone
// else's list, remove a title), its 7 passing tests, and the 3 tests in tests/test_hardening.py (Part 4).
// Checked by tracing the starter: middleware.py line 53, the early return for a caller without a token, runs in
// test_get_one_title and test_search_by_title_ignores_case (and in the Part 4 search test), yet no visible test
// sends more requests than the limit without a token. Running a line is not checking it.
// Bugs from scenario.json: B1 and B3 in add_item; B2 and B4 in remove_item; B2 again in mark_watched; B3's second
// half in ListRepo.save's retry; B4's second half (a missing title answered 204); B5 the shadowed route; B6 the
// rate limiter's skip. This figure is below the PremiumBreak.
const LABEL_X = 20;
const LABEL_W = 250;
const COL_X = 286;
const COL_W = 104;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 32;
const ROW_GAP = 6;

const PATHS = [
  { id: "router", label: "Router.match: picks a route" },
  { id: "watched", label: "DELETE .../items/watched route" },
  { id: "auth", label: "authenticate: token or 401" },
  { id: "member", label: "rate_limit: a member" },
  { id: "anon", label: "rate_limit: no token" },
  { id: "validate", label: "validate: a bad body is 400" },
  { id: "add", label: "add_item: store, refuse others" },
  { id: "remove", label: "remove_item: write the list back" },
  { id: "missing", label: "remove_item: missing title is 404" },
  { id: "mark", label: "PATCH route: mark_watched" },
  { id: "retry", label: "ListRepo.save: retry when busy" },
  { id: "search", label: "Catalogue: search and get" },
] as const;

type PathId = (typeof PATHS)[number]["id"];

const COLUMNS: {
  id: string;
  title: string;
  tone: LayoutTone;
  step: number;
  cells: Partial<Record<PathId, string>>;
  ring?: PathId[];
}[] = [
  {
    id: "failing",
    title: "3 failing",
    tone: "red",
    step: 1,
    cells: { router: "yes", auth: "yes", add: "fails", remove: "fails" },
  },
  {
    id: "passing",
    title: "7 passing",
    tone: "teal",
    step: 1,
    cells: { router: "yes", auth: "yes", member: "yes", add: "yes", search: "yes" },
  },
  {
    id: "part4",
    title: "3 for Part 4",
    tone: "blue",
    step: 1,
    cells: { router: "yes", auth: "yes", add: "yes", remove: "yes", search: "yes" },
  },
  {
    id: "none",
    title: "Visible test?",
    tone: "orange",
    step: 2,
    cells: { watched: "none", anon: "none", validate: "none", missing: "none", mark: "none", retry: "none" },
  },
  {
    id: "bug",
    title: "Planted bug",
    tone: "red",
    step: 3,
    cells: {
      watched: "B5",
      anon: "B6",
      add: "B1, B3",
      remove: "B2, B4",
      missing: "B4, 404 half",
      mark: "B2, again",
      retry: "B3, retry half",
    },
    ring: ["watched", "anon"],
  },
];

const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);
const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);

const pathBoxes: LayoutShape[] = PATHS.map((p, i) => ({
  id: `path-${p.id}`,
  type: "box",
  x: LABEL_X,
  y: rowY(i),
  w: LABEL_W,
  h: ROW_H,
  label: p.label,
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
  step: c.step,
}));

const cells: LayoutShape[] = COLUMNS.flatMap((c, ci) =>
  PATHS.flatMap((p, ri) => {
    const text = c.cells[p.id];
    if (!text) return [];
    const shape: LayoutShape = {
      id: `${c.id}-${p.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: c.tone,
      highlight: c.ring?.includes(p.id) ? true : undefined,
      step: c.step,
    };
    return [shape];
  })
);

const FOOT_Y = rowY(PATHS.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "What the visible tests check, and where the six bugs sit",
  width: 860,
  height: FOOT_Y + 92,
  steps: [
    { title: "What the 13 visible tests check, path by path", covers: "tests/test_api.py, tests/test_hardening.py" },
    { title: "Six paths no visible test checks", covers: "the untouched cells" },
    { title: "Where the six planted bugs sit", covers: "B1 to B6" },
  ],
  shapes: [
    {
      id: "head-paths",
      type: "text",
      x: LABEL_X,
      y: ROW_Y - 30,
      w: LABEL_W,
      h: 22,
      label: "Path, in request order",
      tone: "neutral",
      step: 1,
    },
    ...pathBoxes,
    ...headers,
    ...cells,
    {
      id: "foot-filled",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 818,
      h: 22,
      label: "A cell is filled when a test in that group sends a request down that path and checks the answer.",
      tone: "neutral",
      step: 1,
    },
    {
      id: "foot-none",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 818,
      h: 22,
      label: "Six paths have no visible test. Every visible test can pass while they are wrong.",
      tone: "orange",
      step: 2,
    },
    {
      id: "foot-bugs",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 56,
      w: 818,
      h: 22,
      label: "B5, B6 and the second halves of B2, B3 and B4 sit in those rows. Only validate's empty row holds no bug.",
      tone: "red",
      step: 3,
    },
  ],
};

export default spec;
