import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { AGENT_TONE } from "@/components/diagrams/presets/agents";

// Working With the AI: the loop as a control loop with two gates (review, run) and the two ways candidates leave it.
// Exit 1 skips the review gate (accepting unread code). Exit 2 skips reading the failure (prompting again blind).
// Step 4 is the way back from a red test: read the failure, one hypothesis, then a smaller prompt or the change by hand.
// Tones from the agents legend: you orange, the model green, checks lime, failure red.
const ROW_Y = 70;
const ROW_H = 56;

const STATIONS = [
  { id: "plan", label: "Plan one change", sub: "file, contract, test", x: 20, w: 150, tone: AGENT_TONE.task },
  { id: "prompt", label: "Small prompt", sub: "one change, a boundary", x: 200, w: 150, tone: AGENT_TONE.model },
  { id: "review", label: "Review the diff", sub: "before it runs", x: 380, w: 150, tone: AGENT_TONE.check },
  { id: "run", label: "Run the tests", sub: "the named test first", x: 560, w: 150, tone: AGENT_TONE.check },
  { id: "say", label: "Say what you did", sub: "then commit", x: 740, w: 140, tone: AGENT_TONE.task },
] as const;

const stations: LayoutShape[] = STATIONS.map((s) => ({
  id: s.id,
  type: "box",
  x: s.x,
  y: ROW_Y,
  w: s.w,
  h: ROW_H,
  label: s.label,
  sub: s.sub,
  tone: s.tone,
  fill: "pastel",
  highlight: s.id === "review" ? true : undefined,
  step: 1,
}));

const forward: LayoutShape[] = STATIONS.slice(0, -1).map((s, i) => ({
  id: `a-${s.id}`,
  type: "arrow",
  x: 0,
  y: 0,
  from: s.id,
  to: STATIONS[i + 1].id,
  step: 1,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "The loop as a control loop, with its two failure exits",
  width: 900,
  height: 420,
  steps: [
    { title: "One change per lap: plan, prompt, review, run, say", covers: "The loop" },
    { title: "Exit 1: accepting code you have not read", covers: "Owning the code" },
    { title: "Exit 2: prompting again without reading the failure", covers: "Verifying the AI's output" },
    { title: "The way back: read the failure first", covers: "One hypothesis at a time" },
  ],
  shapes: [
    ...stations,
    ...forward,
    {
      id: "next",
      type: "arrow",
      x: 0,
      y: 0,
      from: "say",
      to: "plan",
      via: [
        [810, 30],
        [95, 30],
      ],
      label: "next change",
      dashed: true,
      step: 1,
    },
    {
      id: "unread",
      type: "box",
      x: 380,
      y: 210,
      w: 230,
      h: ROW_H,
      label: "Accept it unread",
      sub: "first read when asked to explain it",
      tone: AGENT_TONE.failure,
      fill: "pastel",
      step: 2,
    },
    {
      id: "exit-1",
      type: "arrow",
      x: 0,
      y: 0,
      from: "prompt",
      to: "unread",
      label: "skip the review",
      tone: AGENT_TONE.failure,
      dashed: true,
      step: 2,
    },
    {
      id: "retry",
      type: "box",
      x: 200,
      y: 320,
      w: 330,
      h: ROW_H,
      label: "Prompt again, failure unread",
      sub: "each new prompt is a guess",
      tone: AGENT_TONE.failure,
      fill: "pastel",
      step: 3,
    },
    {
      id: "exit-2",
      type: "arrow",
      x: 0,
      y: 0,
      from: "run",
      to: "retry",
      via: [[635, 348]],
      label: "a test fails",
      tone: AGENT_TONE.failure,
      dashed: true,
      step: 3,
    },
    {
      id: "spiral",
      type: "arrow",
      x: 0,
      y: 0,
      from: "retry",
      to: "prompt",
      tone: AGENT_TONE.failure,
      dashed: true,
      step: 3,
    },
    {
      id: "recover",
      type: "box",
      x: 650,
      y: 320,
      w: 230,
      h: ROW_H,
      label: "Read the failure first",
      sub: "one hypothesis; wrong twice: by hand",
      tone: AGENT_TONE.check,
      fill: "pastel",
      step: 4,
    },
    {
      id: "to-recover",
      type: "arrow",
      x: 0,
      y: 0,
      from: "run",
      to: "recover",
      tone: AGENT_TONE.check,
      step: 4,
    },
    {
      id: "back",
      type: "arrow",
      x: 0,
      y: 0,
      from: "recover",
      to: "prompt",
      via: [
        [765, 400],
        [185, 400],
        [185, 160],
      ],
      label: "smaller prompt",
      tone: AGENT_TONE.check,
      step: 4,
    },
  ],
};

export default spec;
