import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The review scenario's 60 minutes, from scenario.json (10 + 12 + 18 + 15) plus 5 for the spoken verdict.
// Widths are to scale: 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "orient", label: "Orient", sub: "0 to 10 min", from: 0, to: 10, tone: "blue" },
  { id: "triage", label: "Triage with\nthe AI", sub: "10 to 22 min", from: 10, to: 22, tone: "orange" },
  { id: "prove", label: "Prove or disprove", sub: "22 to 40 min", from: 22, to: 40, tone: "teal" },
  { id: "fix", label: "REVIEW.md\nand fixes", sub: "40 to 55 min", from: 40, to: 55, tone: "violet" },
  { id: "say", label: "Verdict", sub: "55 to 60", from: 55, to: 60, tone: "neutral" },
] as const;

const NOTES = [
  "Orient: README numbers and guarantees, the PR's claims as a list, the diff's shape. Run tests and bench.",
  "Triage: the AI maps the diff and ranks risk; you read factory.py and close() by hand.",
  "Prove: one failing test per blocker on the fake clock and fake store; mutate once to test the tests.",
  "REVIEW.md and fixes: ranked comments with evidence, the smallest fix per blocker, tests green.",
  "Verdict: request changes, the three deciding reasons, the rollout. Then run checks/.",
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
  highlight: p.id === "prove" ? true : undefined,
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

const spec: LayoutSpec = {
  kind: "layout",
  title: "Review the AI pull request: the 60-minute plan",
  width: 820,
  height: 320,
  steps: PHASES.map((p) => ({ title: p.label.replace("\n", " "), covers: p.sub })),
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 12,
      w: 720,
      h: 22,
      label: "Our plan for this scenario. Minutes from the start of the round.",
      tone: "neutral",
      step: 1,
    },
    ...boxes,
    ...ticks,
    ...notes,
    {
      id: "late",
      type: "text",
      x: X0,
      y: 284,
      w: 720,
      h: 22,
      label: "Late at minute 40? Drop the should-fix fixes. Never drop a blocker's failing test or the verdict.",
      tone: "red",
      step: 5,
    },
  ],
};

export default spec;
