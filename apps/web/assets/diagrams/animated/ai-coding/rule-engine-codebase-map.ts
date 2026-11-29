import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Payment rule engine: which starter files each part touches, and where the two planted bugs sit.
// Rows are files, columns are the reading pass and the four parts. Step N reveals column N, so the reader sees the
// work move from the engine and loader (read first) to the lexer, parser and conditions (parts 1 to 4).
const LABEL_X = 20;
const LABEL_W = 200;
const COL_X = 240;
const COL_W = 108;
const COL_GAP = 8;
const ROW_Y = 84;
const ROW_H = 36;
const ROW_GAP = 8;

const FILES = [
  { id: "readme", label: "README.md" },
  { id: "models", label: "screening/models.py" },
  { id: "loader", label: "screening/loader.py" },
  { id: "engine", label: "screening/engine.py" },
  { id: "lexer", label: "screening/lexer.py" },
  { id: "parser", label: "screening/parser.py" },
  { id: "conditions", label: "screening/conditions.py" },
  { id: "cli", label: "screening/cli.py" },
  { id: "tests", label: "tests/ and your tests" },
] as const;

type FileId = (typeof FILES)[number]["id"];

const COLUMNS: { id: string; title: string; tone: LayoutTone; cells: Partial<Record<FileId, string>> }[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      readme: "the brief",
      models: "fields, Decimal",
      loader: "B2: off by 1",
      engine: "B1: REVIEW",
      tests: "run them",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      loader: "fix B2",
      engine: "fix B1",
      lexer: "str, field, ==",
      parser: "comparison",
      conditions: "Compare",
      tests: "first match",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: { lexer: "and, or", parser: "or over and", conditions: "And, Or", tests: "truth table" },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: { lexer: "( and )", parser: "primary", tests: "nesting" },
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      lexer: "numbers",
      parser: "type checks",
      conditions: "Decimal",
      engine: "add line",
      cli: "exit 2",
      tests: "boundaries",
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
    const bug = text.startsWith("B1") || text.startsWith("B2");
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
  title: "Payment rule engine: which files each part touches",
  width: 830,
  height: FOOT_Y + 64,
  steps: [
    { title: "Read first: the two planted bugs", covers: "engine.py and loader.py" },
    { title: "Part 1: equality, first match, default allow", covers: "lexer, parser, conditions" },
    { title: "Part 2: and, or, with and binding tighter", covers: "parser grammar" },
    { title: "Part 3: parentheses to any depth", covers: "parser primary" },
    { title: "Part 4: amounts, either-side fields, errors", covers: "types, lines, CLI" },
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
      w: 790,
      h: 22,
      label:
        "Red: the two planted bugs. Both sit in files the brief tells you exist, not in the stubs you are asked to write.",
      tone: "red",
      step: 1,
    },
    {
      id: "foot-parser",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 790,
      h: 22,
      label: "The parser changes in every part; the engine loop never changes shape after part 1.",
      tone: "neutral",
      step: 5,
    },
  ],
};

export default spec;
