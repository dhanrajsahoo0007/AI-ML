import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Reviewing AI-Written Code: our review order for a 60-minute round (our recommendation, not a company rule). It
// subdivides the review scenario's plan (scenarios/review-the-ai-pull-request.mdx: orient 0-10, triage 10-22,
// prove 22-40, write and fix 40-55, verdict 55-60) into contract, claims, by hand and AI traces.
// Widths are to scale: 14 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 14;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "contract", label: "Contract", sub: "0 to 5", from: 0, to: 5, tone: "blue" },
  { id: "claims", label: "Claims", sub: "5 to 10", from: 5, to: 10, tone: "blue" },
  { id: "byhand", label: "By hand", sub: "10 to 16", from: 10, to: 16, tone: "orange" },
  { id: "traces", label: "AI traces", sub: "16 to 22", from: 16, to: 22, tone: "green" },
  { id: "tests", label: "A test per blocker", sub: "22 to 40 min", from: 22, to: 40, tone: "lime" },
  { id: "write", label: "Rank and write", sub: "40 to 55 min", from: 40, to: 55, tone: "violet" },
  { id: "verdict", label: "Verdict", sub: "55 to 60", from: 55, to: 60, tone: "neutral" },
] as const;

const NOTES = [
  "Contract: the README's numbers and guarantees, before any diff.",
  "Claims: every claim in the PR description, listed now, judged later.",
  "By hand: the short files that decide start-up, capacity and shutdown.",
  "AI traces: every exception path, every removal, every config read, each with a line.",
  "A test per blocker: each fails on the PR as opened, on the repo's own fakes.",
  "Rank and write: blocker, should fix or nit; the smallest fix for each blocker.",
  "Verdict: say it first, then the three reasons that decide it.",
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
  fill: "pastel",
  highlight: p.id === "tests" ? true : undefined,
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

const LATE_Y = 150 + NOTES.length * 26 + 6;

const spec: LayoutSpec = {
  kind: "layout",
  title: "A review order that fits 60 minutes",
  width: 940,
  height: LATE_Y + 36,
  steps: PHASES.map((p) => ({ title: p.label, covers: p.sub })),
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 12,
      w: 840,
      h: 22,
      label: "Our order for a 60-minute review round, to scale. Minutes from the start.",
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
      y: LATE_Y,
      w: 840,
      h: 22,
      label: "Late at minute 40? Leave should-fix items as comments. Never drop a blocker's test or the verdict.",
      tone: "red",
      step: 7,
    },
  ],
};

export default spec;
