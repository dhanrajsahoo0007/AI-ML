import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The payment rule engine's 60 minutes, from the dossier's budget: 3 reading and asking, 12 + 13 + 13 + 12 on the
// four parts, 7 for the grader suite and the talk-through. Widths are to scale, as in sixty-minute-plan.ts:
// 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "read", label: "Ask", sub: undefined, from: 0, to: 3, tone: "neutral" },
  { id: "p1", label: "Part 1: equality", sub: "3 to 15 min", from: 3, to: 15, tone: "blue" },
  { id: "p2", label: "Part 2: and, or", sub: "15 to 28 min", from: 15, to: 28, tone: "orange" },
  { id: "p3", label: "Part 3: brackets", sub: "28 to 41 min", from: 28, to: 41, tone: "violet" },
  { id: "p4", label: "Part 4: amounts", sub: "41 to 53 min", from: 41, to: 53, tone: "teal" },
  { id: "wrap", label: "Checks", sub: "53 to 60", from: 53, to: 60, tone: "green" },
] as const;

const NOTES = [
  "0 to 3: run the tests, read engine.py and loader.py, ask about case, quotes and bad rules.",
  "Part 1: fix the two bugs, then a lexer that reads strings whole and a one-comparison parser.",
  "Part 2: a grammar with or above and; write the truth-table test before you prompt.",
  "Part 3: brackets fall out of the grammar as one more branch in primary.",
  "Part 4: Decimal literals, type checks at load time, line numbers, exit code 2 in the CLI.",
  "53 to 60: run checks/ once, fix what it finds, then explain the design and the trade-offs.",
];

const boxes: LayoutShape[] = PHASES.map((p, i) => ({
  id: p.id,
  type: "box",
  x: X0 + p.from * PER_MIN,
  y: BAR_Y,
  w: (p.to - p.from) * PER_MIN - 2,
  h: BAR_H,
  label: p.label,
  sub: p.sub,
  tone: p.tone,
  highlight: p.id === "p2" ? true : undefined,
  step: i + 1,
}));

const ticks: LayoutShape[] = [0, 15, 30, 45, 60].map((m) => ({
  id: `tick-${m}`,
  type: "text",
  x: X0 + m * PER_MIN - 20,
  y: BAR_Y + BAR_H + 6,
  w: 40,
  h: 20,
  label: `${m}`,
  tone: "neutral",
  step: 1,
}));

const notes: LayoutShape[] = NOTES.map((text, i) => ({
  id: `note-${PHASES[i].id}`,
  type: "text",
  x: X0,
  y: 150 + i * 26,
  w: 720,
  h: 22,
  label: text,
  tone: PHASES[i].tone,
  step: i + 1,
}));

const CUT_Y = 150 + NOTES.length * 26 + 10;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Payment rule engine: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({ title: p.sub ? `${p.label}, ${p.sub}` : "Read and ask, 0 to 3 min", covers: p.label })),
    { title: "When you are late: what to cut first", covers: "scope" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 12,
      w: 720,
      h: 22,
      label: "Our budget for this scenario, not a company rule. Minutes from the start of the round.",
      tone: "neutral",
      step: 1,
    },
    ...boxes,
    ...ticks,
    ...notes,
    {
      id: "cut",
      type: "text",
      x: X0,
      y: CUT_Y,
      w: 720,
      h: 22,
      label:
        "Late at minute 41? Cut part 4's field-versus-field case first. Never cut the checks run or the explanation.",
      tone: "red",
      step: 7,
    },
  ],
};

export default spec;
