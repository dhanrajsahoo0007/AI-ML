import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The order refund service's 60 minutes, from the dossier's budget: 4 orienting, 15 + 12 + 13 + 12 on the four
// parts (scenario.json), 4 for the grader suite and the talk-through. Widths are to scale: 14 units per minute
// from x = 50, minus a 2-unit gap so boxes never touch (14 rather than 12 so the 4-minute boxes hold their labels).
const X0 = 50;
const PER_MIN = 14;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "orient", label: "Orient", sub: undefined, from: 0, to: 4, tone: "neutral" },
  { id: "p1", label: "Part 1: trace", sub: "4 to 19 min", from: 4, to: 19, tone: "blue" },
  { id: "p2", label: "Part 2: rules", sub: "19 to 31 min", from: 19, to: 31, tone: "orange" },
  { id: "p3", label: "Part 3: money", sub: "31 to 44 min", from: 31, to: 44, tone: "violet" },
  { id: "p4", label: "Part 4: states", sub: "44 to 56 min", from: 44, to: 56, tone: "teal" },
  { id: "wrap", label: "Checks", sub: undefined, from: 56, to: 60, tone: "green" },
] as const;

const NOTES = [
  "0 to 4: the README, the incident and its log, run the tests and the replay, write your questions.",
  "Part 1: trace the two keys to the line that writes them, fix it, then read what still fails.",
  "Part 2: find the policy file, transcribe it in its order, then check facts() against orders.py.",
  "Part 3: exact money rounded once, what is left from payments, and the cap inside payments.",
  "Part 4: a row before the call, unknown is not failed, resume() asks payments before it sends.",
  "56 to 60: run checks/ once, fix what it finds, then say what each of your tests proves.",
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
  highlight: p.id === "orient" ? true : undefined,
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
  w: 840,
  h: 22,
  label: text,
  tone: PHASES[i].tone,
  step: i + 1,
}));

const CUT_Y = 150 + NOTES.length * 26 + 10;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Order refund service: the 60-minute plan",
  width: 940,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({
      title: p.sub ? `${p.label}, ${p.sub}` : p.id === "orient" ? "Orient, 0 to 4 min" : "Checks and explain, 56 to 60",
      covers: p.label,
    })),
    { title: "When you are late: what to cut first", covers: "scope" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 12,
      w: 840,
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
      w: 840,
      h: 22,
      label:
        "Late at minute 44? Cut explain() and the rules-as-data polish. Never cut the SUP-2291 test or the checks run.",
      tone: "red",
      step: 7,
    },
  ],
};

export default spec;
