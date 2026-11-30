import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// How You Are Graded: the four graded areas (rows) against the four kinds of evidence an interviewer has (columns).
// A cell says what that evidence shows about that area; an empty cell means it shows little. Step N fills row N.
// The transcript column is the only one with a cell in every row, so it is highlighted. Platform facts behind the
// header subs: CoderPad saves every prompt for playback; HackerRank and CodeSignal keep a transcript and a replay
// (official docs, research/formats.md).
const LABEL_X = 20;
const LABEL_W = 190;
const COL_X = 230;
const COL_W = 150;
const COL_GAP = 10;
const HEAD_Y = 44;
const HEAD_H = 52;
const ROW_Y = 112;
const ROW_H = 58;
const ROW_GAP = 10;

const COLUMNS = [
  { id: "transcript", label: "Prompt transcript", sub: "saved for playback" },
  { id: "say", label: "What you say", sub: "live, on the call" },
  { id: "tests", label: "Your tests", sub: "each run, each new test" },
  { id: "code", label: "The final code", sub: "the diff at the end" },
] as const;

type ColumnId = (typeof COLUMNS)[number]["id"];

const AREAS: { id: string; label: string; tone: LayoutTone; cells: Partial<Record<ColumnId, string>> }[] = [
  {
    id: "scope",
    label: "Scoping and\nplanning",
    tone: "orange",
    cells: {
      transcript: "First prompt:\nwhen and how big",
      say: "Your questions\nand the plan",
      tests: "Tests run before\nthe first prompt",
    },
  },
  {
    id: "own",
    label: "Owning the\ncode",
    tone: "violet",
    cells: {
      transcript: "How big each\npaste or edit is",
      say: 'Your answer to\n"what does this\ncode do?"',
      code: "A shape you\ncan defend",
    },
  },
  {
    id: "verify",
    label: "Verifying the\nAI's output",
    tone: "lime",
    cells: {
      transcript: "Pushback on\nthe AI's claims",
      tests: "A run after\nevery change",
      code: "Your own tests\nin the diff",
    },
  },
  {
    id: "talk",
    label: "Communication",
    tone: "blue",
    cells: {
      transcript: "Why each prompt\nwas sent",
      say: "Narration and\nthe wrap-up",
    },
  },
];

const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);
const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);

const headers: LayoutShape[] = COLUMNS.map((c, i) => ({
  id: `head-${c.id}`,
  type: "box",
  x: colX(i),
  y: HEAD_Y,
  w: COL_W,
  h: HEAD_H,
  label: c.label,
  sub: c.sub,
  tone: "neutral",
  highlight: c.id === "transcript" ? true : undefined,
  step: 1,
}));

const areaBoxes: LayoutShape[] = AREAS.map((a, i) => ({
  id: `area-${a.id}`,
  type: "box",
  x: LABEL_X,
  y: rowY(i),
  w: LABEL_W,
  h: ROW_H,
  label: a.label,
  tone: a.tone,
  fill: "pastel",
  step: 1,
}));

const cells: LayoutShape[] = AREAS.flatMap((a, ri) =>
  COLUMNS.flatMap((c, ci) => {
    const text = a.cells[c.id];
    if (!text) return [];
    const cell: LayoutShape = {
      id: `${a.id}-${c.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: a.tone,
      step: ri + 1,
    };
    return [cell];
  })
);

const FOOT_Y = rowY(AREAS.length) + 6;

const spec: LayoutSpec = {
  kind: "layout",
  title: "The four graded areas and the evidence each one draws on",
  width: 880,
  height: FOOT_Y + 34,
  steps: [
    { title: "Scoping and planning", covers: "first prompt, questions, first test run" },
    { title: "Owning the code", covers: "paste size, explanations, the design" },
    { title: "Verifying the AI's output", covers: "pushback, test runs, your tests" },
    { title: "Communication", covers: "why each prompt, narration, wrap-up" },
  ],
  shapes: [
    {
      id: "head-note",
      type: "text",
      x: LABEL_X,
      y: 12,
      w: 840,
      h: 22,
      label: "Rows: the four graded areas. Columns: the evidence the interviewer has. An empty cell shows little.",
      tone: "neutral",
      step: 1,
    },
    ...headers,
    ...areaBoxes,
    ...cells,
    {
      id: "foot",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 840,
      h: 22,
      label: "Only the transcript column touches all four rows. In your own IDE, the screen share plays its part.",
      tone: "neutral",
      step: 4,
    },
  ],
};

export default spec;
