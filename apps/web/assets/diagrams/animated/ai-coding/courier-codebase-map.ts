import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Courier pay tracker: which starter files each part touches, and where the two planted bugs sit.
// Rows are files, columns are the reading pass and the four parts; step N reveals column N. The page shows this
// figure above the premium break, so the red cells say where to look and what to compare, never what the fix is.
// Line numbers are the starter's: money.py line 55 (round_cents), clock.py line 38 (duration_seconds), loader.py
// line 114 (the "ends before it starts" check). rates.py does not exist in the starter: part 4 adds it.
const LABEL_X = 20;
const LABEL_W = 200;
const COL_X = 236;
const COL_W = 116;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 36;
const ROW_GAP = 8;

const FILES = [
  { id: "readme", label: "README.md" },
  { id: "money", label: "courierpay/money.py" },
  { id: "clock", label: "courierpay/clock.py" },
  { id: "ledger", label: "courierpay/ledger.py" },
  { id: "loader", label: "courierpay/loader.py" },
  { id: "tracker", label: "courierpay/tracker.py" },
  { id: "rates", label: "courierpay/rates.py (new)" },
  { id: "cli", label: "courierpay/cli.py" },
  { id: "tests", label: "tests/ and your tests" },
] as const;

type FileId = (typeof FILES)[number]["id"];

const COLUMNS: { id: string; title: string; tone: LayoutTone; cells: Partial<Record<FileId, string>> }[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      readme: "brief, then\nanswers",
      money: "B1: rule 4\nvs line 55",
      clock: "B2: docstring\nvs line 38",
      ledger: "no repeat check",
      loader: "line 114 check",
      tracker: "the notes",
      tests: "run: 1 FAIL",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      money: "fix B1",
      clock: "fix B2",
      tracker: "bill, seen ids",
      tests: "one-hour pair",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: { tracker: "unpaid, runs", tests: "straddle, repeat" },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: { tracker: "hold over 3h", tests: "airport test\nchanged" },
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      rates: "RateHistory",
      tracker: "rate_at(start)",
      cli: "full report",
      tests: "back-dated raise",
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
    const bug = text.startsWith("B1:") || text.startsWith("B2:");
    const shape: LayoutShape = {
      id: `${c.id}-${f.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: bug ? "red" : c.tone,
      highlight: bug ? true : undefined,
      step: ci + 1,
    };
    return [shape];
  })
);

const FOOT_Y = rowY(FILES.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Courier pay tracker: which files each part touches",
  width: 860,
  height: FOOT_Y + 64,
  steps: [
    { title: "Read first: where the two planted bugs sit", covers: "money.py and clock.py" },
    { title: "Part 1: bill deliveries, skip repeats", covers: "tracker.py and both fixes" },
    { title: "Part 2: pay out up to a time, report unpaid", covers: "tracker.py" },
    { title: "Part 3: hold deliveries over 3 hours", covers: "tracker.py and a given test" },
    { title: "Part 4: effective-dated rates", covers: "rates.py and tracker.py" },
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
      id: "foot-bugs",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 820,
      h: 22,
      label:
        "Red: the two planted bugs, both in helpers the brief calls done. Compare what each one promises with its code.",
      tone: "red",
      step: 1,
    },
    {
      id: "foot-tracker",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 820,
      h: 22,
      label: "tracker.py changes in every part; rates.py is the only new file; part 3 changes a test you were given.",
      tone: "neutral",
      step: 5,
    },
  ],
};

export default spec;
