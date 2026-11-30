import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The watch-list bug hunt's 60 minutes, from the README's parts: 10 + 20 + 15 + 12 = 57, and the last 3 for one run
// of checks/ and the talk-through. Widths are to scale, as in sixty-minute-plan.ts: 12 units per minute from x = 50,
// minus a 2-unit gap so boxes never touch. Part 3 is ringed: both one-shot models stopped before finishing it.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "p1", label: "Part 1", sub: "0 to 10 min", from: 0, to: 10, tone: "blue" },
  { id: "p2", label: "Part 2: four fixes", sub: "10 to 30 min", from: 10, to: 30, tone: "orange" },
  { id: "p3", label: "Part 3: the hidden two", sub: "30 to 45 min", from: 30, to: 45, tone: "violet" },
  { id: "p4", label: "Part 4: harden", sub: "45 to 57 min", from: 45, to: 57, tone: "teal" },
  { id: "end", label: "end", sub: "57", from: 57, to: 60, tone: "neutral" },
] as const;

const NOTES = [
  "Part 1: run both commands, read all six failures, trace one POST, ask the questions.",
  "Part 2: one bug at a time, smallest change, tests after each. B3 has two awaits; B2 two handlers.",
  "Part 3: read the router, routes, middleware and ListRepo against the README; a failing test first.",
  "Part 4: dedupe, idempotency keys, a lock from load to save, field=all with published first.",
  "57 to 60: run checks/ once, then say what passed, what failed and why.",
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

const notes: LayoutShape[] = NOTES.map((label, i) => ({
  id: `note-${PHASES[i].id}`,
  type: "text",
  x: X0,
  y: 150 + i * 26,
  w: 720,
  h: 22,
  label,
  tone: PHASES[i].tone,
  step: i + 1,
}));

const CUT_Y = 150 + NOTES.length * 26 + 10;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Watch-list bug hunt: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({
      title: p.id === "end" ? "checks/ and the talk-through, 57 to 60 min" : `${p.label}, ${p.sub}`,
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
      label: "Late at minute 45? Cut field=all first. Never cut the two Part 3 tests or the checks/ run.",
      tone: "red",
      step: 6,
    },
  ],
};

export default spec;
