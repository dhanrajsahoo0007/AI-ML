import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The peer payments app's 60 minutes, from the dossier's budget: 10 minutes of scope (part 1), then 15 + 12 + 13 on
// parts 2 to 4, and 10 for the grader suite, fixes and the walk-through. Widths are to scale, as in
// sixty-minute-plan.ts: 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "p1", label: "Part 1: scope", sub: "0 to 10 min", from: 0, to: 10, tone: "orange" },
  { id: "p2", label: "Part 2: the core", sub: "10 to 25 min", from: 10, to: 25, tone: "blue" },
  { id: "p3", label: "Part 3: service", sub: "25 to 37 min", from: 25, to: 37, tone: "teal" },
  { id: "p4", label: "Part 4: requests", sub: "37 to 50 min", from: 37, to: 50, tone: "violet" },
  { id: "wrap", label: "Checks, talk", sub: "50 to 60", from: 50, to: 60, tone: "green" },
] as const;

const NOTES = [
  "0 to 10: read the starter, ask about limits and identity, write SCOPE.md. No prompt for code before it is agreed.",
  "Part 2: fix the clock, then exact money, checks before changes, a payment and its two entries together.",
  "Part 3: the sender from context, keys per user reserved first, a race test held open by a gate.",
  "Part 4: requests that pay or stay pending, reversal as two new entries, every balance equal to its history.",
  "50 to 60: run checks/ once, fix what it finds, then walk through _move and _run_once.",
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
  highlight: p.id === "p1" ? true : undefined,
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
  title: "Peer payments app: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({ title: `${p.label}, ${p.sub}`, covers: p.label })),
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
        "Late at minute 37? Describe requests instead of building them. Never cut the lock, the per-user key or checks/.",
      tone: "red",
      step: 6,
    },
  ],
};

export default spec;
