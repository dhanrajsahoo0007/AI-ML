import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Invoice payment matching's 60 minutes, from the dossier's budget: 4 reading and asking, 12 + 12 + 13 + 13 on the
// four parts, 6 for the grader suite and the talk-through. Widths are to scale, as in courier-sixty-minute-plan.ts:
// 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch. Part 3 is ringed: the round turns on the
// rule order it settles.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "read", label: "Ask", sub: undefined, from: 0, to: 4, tone: "neutral" },
  { id: "p1", label: "Part 1: memo", sub: "4 to 16 min", from: 4, to: 16, tone: "blue" },
  { id: "p2", label: "Part 2: exact", sub: "16 to 28 min", from: 16, to: 28, tone: "orange" },
  { id: "p3", label: "Part 3: tolerance", sub: "28 to 41 min", from: 28, to: 41, tone: "violet" },
  { id: "p4", label: "Part 4: leftovers", sub: "41 to 54 min", from: 41, to: 54, tone: "teal" },
  { id: "wrap", label: "Checks", sub: "54 to 60", from: 54, to: 60, tone: "green" },
] as const;

const NOTES = [
  "0 to 4: run the tests, read memo.py, loader.py and the data; ask about rule order and a bad id in a memo.",
  "Part 1: fix both bugs; the memo rule with a reason per branch; prove a JSON 1347.60 loads exactly.",
  "Part 2: every memo payment first, then the exact pass on what is owed now, earliest due first.",
  "Part 3: the tolerance pass, inclusive and in Decimal; test the two MOSSFERN payments in file order.",
  "Part 4: several ids, all or nothing, earliest due first; the unmatched report keeps every remainder.",
  "54 to 60: run checks/ once, fix what it finds, then explain the passes with the MOSSFERN pair.",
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
  highlight: p.id === "p3" ? true : undefined,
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
  title: "Invoice payment matching: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({ title: p.sub ? `${p.label}, ${p.sub}` : "Read and ask, 0 to 4 min", covers: p.label })),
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
      label: "Late at minute 41? Cut the same-day tie and repeated-id cases first. Never cut the two-payment test.",
      tone: "red",
      step: 7,
    },
  ],
};

export default spec;
