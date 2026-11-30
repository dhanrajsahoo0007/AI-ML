import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Two-Week Practice Plan: one practice session, our recommendation, drawn to scale (8 units per minute from x = 40,
// minus a 2-unit gap). The first 60 minutes run on a timer, like the round: read and plan, the parts in order, then
// the grader suite (checks/) once at the end. After the timer: score yourself from the recording (10 minutes), read
// the scenario page (20) and log tomorrow's focus (5), about 95 minutes in all. A dashed arrow carries the logged
// area back to the start of the next session.
const X0 = 40;
const PER_MIN = 8;
const BAR_Y = 62;
const BAR_H = 56;

type Block = { id: string; label: string; sub: string; from: number; to: number; tone: LayoutTone; step: number };

const BLOCKS: Block[] = [
  { id: "read", label: "Read, ask,\nplan", sub: "0 to 10", from: 0, to: 10, tone: "blue", step: 1 },
  {
    id: "parts",
    label: "The parts, in order:\nsmall prompt, review, run",
    sub: "10 to 52",
    from: 10,
    to: 52,
    tone: "teal",
    step: 2,
  },
  { id: "checks", label: "checks/,\nwrap-up", sub: "52 to 60", from: 52, to: 60, tone: "lime", step: 3 },
  { id: "score", label: "Score\nyourself", sub: "10 min", from: 60, to: 70, tone: "orange", step: 4 },
  { id: "page", label: "Read the\nscenario page", sub: "20 min", from: 70, to: 90, tone: "violet", step: 5 },
  { id: "log", label: "Log", sub: "5 min", from: 90, to: 95, tone: "neutral", step: 6 },
];

const NOTES = [
  "Start the timer and a recording. Read the README, run the given tests, write your questions, say your plan.",
  "Each part: one small prompt, read what comes back, run that part's tests, say what you did.",
  "Near minute 52, run checks/ once. Fix what you can, then say what works and what is left.",
  "Score each question 0, 1 or 2 from the recording, with the sheet on How You Are Graded.",
  "Read the scenario page: its questions, traps and rubric. Compare them with what you did.",
  "Write down your lowest area. It sets the focus of the next session, and of day 14.",
];

const x = (m: number) => X0 + m * PER_MIN;

const boxes: LayoutShape[] = BLOCKS.map((b) => ({
  id: b.id,
  type: "box",
  x: x(b.from),
  y: BAR_Y,
  w: (b.to - b.from) * PER_MIN - 2,
  h: BAR_H,
  label: b.label,
  sub: b.sub,
  tone: b.tone,
  fill: b.tone === "neutral" ? undefined : "soft",
  highlight: b.id === "checks" ? true : undefined,
  step: b.step,
}));

const ticks: LayoutShape[] = [0, 15, 30, 45, 60, 75, 90].map((m) => ({
  id: `tick-${m}`,
  type: "text",
  x: x(m) - 20,
  y: BAR_Y + BAR_H + 4,
  w: 40,
  h: 18,
  label: `${m}`,
  tone: "neutral",
  step: m <= 60 ? 1 : 4,
}));

const notes: LayoutShape[] = NOTES.map((text, i) => ({
  id: `note-${BLOCKS[i].id}`,
  type: "text",
  x: X0,
  y: 186 + i * 24,
  w: 760,
  h: 20,
  label: `${i + 1}. ${text}`,
  tone: BLOCKS[i].tone === "lime" ? "neutral" : BLOCKS[i].tone,
  step: BLOCKS[i].step,
}));

const LOOP_Y = 156;

const spec: LayoutSpec = {
  kind: "layout",
  title: "One practice session: our recommended loop",
  width: 840,
  height: 186 + NOTES.length * 24 + 12,
  steps: [
    { title: "Start the timer: read, ask, plan", covers: "minutes 0 to 10" },
    { title: "Work the parts in order", covers: "minutes 10 to 52" },
    { title: "Run checks/ once, then wrap up", covers: "minutes 52 to 60" },
    { title: "Score yourself from the recording", covers: "10 minutes after the timer" },
    { title: "Read the scenario page", covers: "20 minutes" },
    { title: "Log your weakest area for next time", covers: "5 minutes, then the next session" },
  ],
  shapes: [
    {
      id: "timer",
      type: "text",
      x: x(0),
      y: 14,
      w: 60 * PER_MIN,
      h: 20,
      label: "On a 60-minute timer, as in the round",
      tone: "neutral",
      step: 1,
    },
    {
      id: "timer-bracket",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [x(0), 46],
        [x(0), 40],
        [x(60) - 2, 40],
        [x(60) - 2, 46],
      ],
      tone: "neutral",
      step: 1,
    },
    {
      id: "after",
      type: "text",
      x: x(60),
      y: 14,
      w: 35 * PER_MIN,
      h: 20,
      label: "After the timer",
      tone: "neutral",
      step: 4,
    },
    ...boxes,
    ...ticks,
    {
      id: "next",
      type: "arrow",
      x: 0,
      y: 0,
      from: "log",
      to: "read",
      via: [
        [x(92.5), LOOP_Y],
        [x(5), LOOP_Y],
      ],
      label: "next session",
      dashed: true,
      tone: "green",
      step: 6,
    },
    ...notes,
  ],
};

export default spec;
