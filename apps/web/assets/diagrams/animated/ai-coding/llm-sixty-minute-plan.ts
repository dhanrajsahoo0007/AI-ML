import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The LLM categoriser's 60 minutes, from the dossier's budget: 3 reading and asking, 10 + 15 + 15 + 12 on the four
// parts (scenario.json, 52 in all), 5 for the grader suite, fixes and the talk-through. Widths are to scale, as in
// sixty-minute-plan.ts: 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch. Part 3 is ringed:
// both one-shot models lost its injection check, and the question that settles it is asked in minute 0 to 3.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "read", label: "Ask", sub: undefined, from: 0, to: 3, tone: "neutral" },
  { id: "p1", label: "Part 1: CSV", sub: "3 to 13 min", from: 3, to: 13, tone: "blue" },
  { id: "p2", label: "Part 2: failures", sub: "13 to 28 min", from: 13, to: 28, tone: "orange" },
  { id: "p3", label: "Part 3: replies", sub: "28 to 43 min", from: 28, to: 43, tone: "violet" },
  { id: "p4", label: "Part 4: nightly", sub: "43 to 55 min", from: 43, to: 55, tone: "teal" },
  { id: "wrap", label: "Checks", sub: "55 to 60", from: 55, to: 60, tone: "green" },
] as const;

const NOTES = [
  "0 to 3: run the tests, read llm.py and the two modules called done, ask which errors and phrases count.",
  "Part 1: fix the reader, then request checks in order, all before the first model call.",
  "Part 2: a timeout on every call, retry only what can succeed, a failed ticket says why and has no category.",
  "Part 3: screen first, the message only in the user turn as JSON, then parse, schema, list, ticket.",
  "Part 4: four slots, results by position, a locked meter, one call priced by hand.",
  "55 to 60: run checks/ once, fix what it finds, then walk through the retry loop and the ladder.",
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
  title: "LLM categoriser: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({ title: p.sub ? `${p.label}, ${p.sub}` : "Read and ask, 0 to 3 min", covers: p.label })),
    { title: "When you are late: what to cut first", covers: "cuts" },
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
        "Late at minute 43? One order test, the rest said aloud. Never cut the retryable set, the ladder or checks/.",
      tone: "red",
      step: 7,
    },
  ],
};

export default spec;
