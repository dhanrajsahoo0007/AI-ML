import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Prompts That Work: prompt scope against what you must read. Lines added, counted on our two scenario repos:
//   the "(" branch of _Parser.primary(), solution/screening/parser.py lines 59 to 65:      7 lines, 1 file
//   or_expr and and_expr, solution/screening/parser.py lines 44 to 56:                    13 lines, 1 file
//   the whole lexer, diff -u starter -> solution screening/lexer.py:                     55 lines added (6 removed)
//   the whole brief, diff -u starter -> solution for all six changed files:              298 lines added (21 removed)
//   the review scenario's pull request, review/pr.patch (diff -ruN against the base):    380 lines added (6 removed)
// Bars are to scale: 1.2 units per line from x = 330 (a 7-line bar is drawn 8 wide).
const LABEL_X = 20;
const LABEL_W = 300;
const X0 = 330;
const PER_LINE = 1.2;
const ROW_Y = 56;
const ROW_STEP = 56;
const BAR_H = 36;

const ROWS: { id: string; label: string; lines: number; files: number; tone: LayoutTone; step: number }[] = [
  { id: "branch", label: "One branch: the ( case in primary()", lines: 7, files: 1, tone: "teal", step: 1 },
  { id: "level", label: "One grammar level: or_expr, and_expr", lines: 13, files: 1, tone: "teal", step: 1 },
  { id: "file", label: "One file: the whole lexer", lines: 55, files: 1, tone: "teal", step: 2 },
  { id: "brief", label: "The whole brief in one paste", lines: 298, files: 6, tone: "red", step: 3 },
  { id: "pr", label: "An agent-sized PR (our review scenario)", lines: 380, files: 8, tone: "red", step: 3 },
];

const barW = (lines: number) => Math.max(8, Math.round(lines * PER_LINE));
const rowY = (i: number) => ROW_Y + i * ROW_STEP;

const rows: LayoutShape[] = ROWS.flatMap((r, i): LayoutShape[] => [
  {
    id: `label-${r.id}`,
    type: "text",
    x: LABEL_X,
    y: rowY(i) + 8,
    w: LABEL_W,
    h: 20,
    label: r.label,
    tone: "neutral",
    step: r.step,
  },
  {
    id: `bar-${r.id}`,
    type: "box",
    x: X0,
    y: rowY(i),
    w: barW(r.lines),
    h: BAR_H,
    tone: r.tone,
    fill: "pastel",
    highlight: r.id === "brief" ? true : undefined,
    step: r.step,
  },
  {
    id: `value-${r.id}`,
    type: "text",
    x: X0 + barW(r.lines) + 8,
    y: rowY(i) + 8,
    w: 140,
    h: 20,
    label: `${r.lines} lines, ${r.files} ${r.files === 1 ? "file" : "files"}`,
    tone: "neutral",
    step: r.step,
  },
]);

const NOTE_Y = rowY(ROWS.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Prompt size against what you must review",
  width: 940,
  height: NOTE_Y + 64,
  steps: [
    { title: "One branch, one grammar level", covers: "7 and 13 lines" },
    { title: "One whole file", covers: "55 lines" },
    { title: "The whole brief, and an agent-sized PR", covers: "298 and 380 lines" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: LABEL_X,
      y: 14,
      w: 900,
      h: 22,
      label: "Lines added by one prompt's change, counted on our two scenario repos",
      tone: "neutral",
      step: 1,
    },
    ...rows,
    {
      id: "note-small",
      type: "text",
      x: LABEL_X,
      y: NOTE_Y,
      w: 900,
      h: 22,
      label: "Rows 1 to 3: one file each, small enough to read before the next prompt.",
      tone: "teal",
      step: 2,
    },
    {
      id: "note-large",
      type: "text",
      x: LABEL_X,
      y: NOTE_Y + 28,
      w: 900,
      h: 22,
      label: "Our view: rows 4 and 5 are more than a 60-minute round can read line by line.",
      tone: "red",
      step: 3,
    },
  ],
};

export default spec;
