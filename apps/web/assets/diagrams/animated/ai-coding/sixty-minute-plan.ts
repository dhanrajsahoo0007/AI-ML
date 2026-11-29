import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Our recommended split of a 60-minute AI-assisted round (not a company rule). Widths are to scale:
// 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "orient", label: "Orient\nand read", sub: "0 to 7 min", from: 0, to: 7, tone: "blue" },
  { id: "plan", label: "Plan", sub: "7 to 12", from: 7, to: 12, tone: "orange" },
  { id: "build", label: "Build or fix in small steps", sub: "12 to 37 min", from: 12, to: 37, tone: "teal" },
  { id: "extend", label: "Extend", sub: "37 to 52 min", from: 37, to: 52, tone: "violet" },
  { id: "wrap", label: "Wrap up", sub: "52 to 60", from: 52, to: 60, tone: "neutral" },
] as const;

const NOTES = [
  "Orient and read: the README, the tests and the entry point. Run the tests once to see what fails.",
  "Plan: ask two or three questions, then say your approach and the order of the parts out loud.",
  "Build or fix: one small change at a time, each one reviewed and tested before the next.",
  "Extend: the follow-up part. Every earlier test stays green while you add it.",
  "Wrap up: run the full suite, then say what is left, what you would test next and the risks.",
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
  highlight: p.id === "build" ? true : undefined,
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
  tone: PHASES[i].tone === "neutral" ? "neutral" : PHASES[i].tone,
  step: i + 1,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "What 60 minutes looks like: our recommended split",
  width: 820,
  height: 290,
  steps: PHASES.map((p) => ({ title: p.label.replace("\n", " "), covers: p.sub })),
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 12,
      w: 720,
      h: 22,
      label: "Our recommendation, not a company rule. Minutes from the start of the round.",
      tone: "neutral",
      step: 1,
    },
    ...boxes,
    ...ticks,
    ...notes,
  ],
};

export default spec;
