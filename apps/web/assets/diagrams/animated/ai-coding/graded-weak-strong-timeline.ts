import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// How You Are Graded: the same 60-minute round run two ways, drawn to scale (12 units per minute from x = 96, minus a
// 2-unit gap so boxes never touch). The weak bar is our composite of failure modes candidates report (pasting the
// whole brief, large unreviewed pastes, tests run late, later parts never reached); it is not one candidate. The
// strong bar follows the recommended split on How the Round Works. Steps: what happened, then the evidence it left.
const X0 = 96;
const PER_MIN = 12;
const BAR_H = 56;
const WEAK_Y = 54;
const STRONG_Y = 172;

type Phase = { id: string; label: string; from: number; to: number; tone: LayoutTone; highlight?: boolean };

const WEAK: Phase[] = [
  { id: "w-paste", label: "Paste it\nall in", from: 0, to: 5, tone: "neutral" },
  { id: "w-wait", label: "Wait, then paste one\nlarge reply, unread", from: 5, to: 30, tone: "neutral" },
  { id: "w-fix", label: 'Tests fail: "fix\nthe tests", again', from: 30, to: 48, tone: "neutral" },
  { id: "w-out", label: "Out of time:\nlast part skipped", from: 48, to: 60, tone: "neutral" },
];

const STRONG: Phase[] = [
  { id: "s-read", label: "Read, run\nthe tests", from: 0, to: 7, tone: "blue" },
  { id: "s-plan", label: "Ask,\nplan", from: 7, to: 12, tone: "orange", highlight: true },
  { id: "s-build", label: "Small prompts: read\nthe diff, run the tests", from: 12, to: 37, tone: "teal" },
  { id: "s-extend", label: "Extend, earlier\ntests green", from: 37, to: 52, tone: "violet" },
  { id: "s-wrap", label: "Full suite,\nwhat is left", from: 52, to: 60, tone: "neutral" },
];

const bar = (phases: Phase[], y: number, step: number): LayoutShape[] =>
  phases.map((p) => ({
    id: p.id,
    type: "box",
    x: X0 + p.from * PER_MIN,
    y,
    w: (p.to - p.from) * PER_MIN - 2,
    h: BAR_H,
    label: p.label,
    sub: `${p.from} to ${p.to}`,
    tone: p.tone,
    fill: p.tone === "neutral" ? undefined : "soft",
    highlight: p.highlight,
    step,
  }));

const ticks: LayoutShape[] = [0, 15, 30, 45, 60].map((m) => ({
  id: `tick-${m}`,
  type: "text",
  x: X0 + m * PER_MIN - 20,
  y: 32,
  w: 40,
  h: 18,
  label: `${m}`,
  tone: "neutral",
  step: 1,
}));

const sideLabel = (id: string, label: string, y: number, step: number): LayoutShape => ({
  id,
  type: "text",
  x: 12,
  y: y + BAR_H / 2 - 10,
  w: 76,
  h: 20,
  label,
  tone: "neutral",
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The same 60 minutes, weak and strong",
  width: 840,
  height: 318,
  steps: [
    { title: "Weak: the AI drives the round", covers: "paste, wait, re-prompt, run out" },
    { title: "What the weak round leaves as evidence", covers: "one prompt, late tests, no answers" },
    { title: "Strong: you drive, the AI types", covers: "read, ask, small prompts, extend" },
    { title: "What the strong round leaves as evidence", covers: "evidence in all four areas" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: X0,
      y: 8,
      w: 720,
      h: 20,
      label: "Our illustration: a composite of reported failure modes, not one candidate. Minutes from the start.",
      tone: "neutral",
      step: 1,
    },
    ...ticks,
    sideLabel("label-weak", "Weak", WEAK_Y, 1),
    ...bar(WEAK, WEAK_Y, 1),
    {
      id: "weak-evidence",
      type: "text",
      x: X0,
      y: WEAK_Y + BAR_H + 6,
      w: 720,
      h: 38,
      label:
        "What the interviewer has: one prompt holding the whole brief, tests first run at minute 30,\nno question asked, and no line explained when asked.",
      tone: "red",
      step: 2,
    },
    sideLabel("label-strong", "Strong", STRONG_Y, 3),
    ...bar(STRONG, STRONG_Y, 3),
    {
      id: "strong-evidence",
      type: "text",
      x: X0,
      y: STRONG_Y + BAR_H + 6,
      w: 720,
      h: 38,
      label:
        "What the interviewer has: tests run at minute 2, two questions by minute 10,\na test seen failing before each fix, and a closing list of what is left.",
      tone: "green",
      step: 4,
    },
    {
      id: "foot",
      type: "text",
      x: X0,
      y: 284,
      w: 720,
      h: 20,
      label: "Both rounds can end with code that passes. Only one leaves evidence in all four areas.",
      tone: "neutral",
      step: 4,
    },
  ],
};

export default spec;
