import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Invoice payment matching: which starter files each part touches, and where the two planted bugs sit.
// Rows are files, columns are the reading pass and the four parts; step N reveals column N. The page shows this
// figure above the premium break, so the red cells say where to look and what to compare, never what the fix is.
// Line numbers are the starter's: memo.py line 18 (the id pattern; its docstring is lines 1 to 15), loader.py
// line 127 (_payment_amount builds the payment amount). The visible test run on the starter prints
// "Ran 20 tests ... FAILED (failures=1, errors=12)": the errors are the matcher and report stubs, the one FAIL is in
// tests/test_memo.py.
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
  { id: "memo", label: "armatch/memo.py" },
  { id: "loader", label: "armatch/loader.py" },
  { id: "models", label: "models.py, money.py" },
  { id: "matcher", label: "armatch/matcher.py" },
  { id: "report", label: "armatch/report.py" },
  { id: "cli", label: "armatch/cli.py" },
  { id: "data", label: "data/, two input files" },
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
      memo: "B1: docstring\nvs the data",
      loader: "B2: line 127\nvs money.py",
      models: "Decimal, frozen",
      matcher: "a stub per\ndecision",
      report: "one stub",
      data: "part paid,\nnet 14 and 30",
      tests: "run: 1 FAIL",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      memo: "fix B1",
      loader: "fix B2",
      matcher: "memo rule,\na reason each",
      tests: "1347.60 exact",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: {
      matcher: "memo pass, then\nexact pass",
      tests: "due order,\nowed now",
    },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: {
      matcher: "tolerance pass",
      tests: "two payments\nin file order",
    },
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      matcher: "several ids,\nall or nothing",
      report: "unmatched\nreport",
      cli: "full run",
      tests: "one bad id",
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
  title: "Invoice payment matching: which files each part touches",
  width: 860,
  height: FOOT_Y + 64,
  steps: [
    { title: "Read first: where the two planted bugs sit", covers: "memo.py and loader.py" },
    { title: "Part 1: the invoice id in the memo", covers: "matcher.py and both fixes" },
    { title: "Part 2: same amount, earliest due first", covers: "matcher.py" },
    { title: "Part 3: the tolerance band", covers: "matcher.py" },
    { title: "Part 4: several invoices and the unmatched report", covers: "matcher.py and report.py" },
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
        "Red: the two planted bugs, both in modules the brief calls done. Compare what each one promises with what it does.",
      tone: "red",
      step: 1,
    },
    {
      id: "foot-matcher",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 820,
      h: 22,
      label: "matcher.py changes in every part; report.py only in part 4. No new file, and the data never changes.",
      tone: "neutral",
      step: 5,
    },
  ],
};

export default spec;
