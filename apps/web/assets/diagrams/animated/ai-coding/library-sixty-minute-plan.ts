import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The library app's 60 minutes, from the dossier's budget: 5 reading the brief, running the team's tests and the
// README's example request; then the README's parts, 8 + 20 + 15 + 12, with the grader suite run once at minute 58,
// inside Part 4. Widths are to scale, as in sixty-minute-plan.ts: 12 units per minute from x = 50, minus a 2-unit gap
// so boxes never touch. Part 1 is ringed: one candidate's report says they spent too long on requirements.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "read", label: "Read", sub: "0 to 5", from: 0, to: 5, tone: "neutral" },
  { id: "p1", label: "Part 1", sub: "5 to 13", from: 5, to: 13, tone: "blue" },
  { id: "p2", label: "Part 2: search", sub: "13 to 33 min", from: 13, to: 33, tone: "orange" },
  { id: "p3", label: "Part 3: LIB-212", sub: "33 to 48 min", from: 33, to: 48, tone: "violet" },
  { id: "p4", label: "Part 4: tests", sub: "48 to 60 min", from: 48, to: 60, tone: "teal" },
] as const;

const NOTES = [
  "0 to 5: the README, the team's tests (5 errors), and the README's example request, read whole.",
  "Part 1: labels into codes, gaps into decisions, each marked asked or assumed. Hard stop at minute 13.",
  "Part 2: Criteria and parse_criteria in search.py, then the filter in list_books, before total and pages.",
  "Part 3: reproduce in the backend, read the ticket's suspects, trace all five numbers, fix the order.",
  "Part 4: unit tests, a fixture where every filter changes the summary, the bug put back; checks/ at 58.",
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
  title: "Library app: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: [
    ...PHASES.map((p) => ({
      title: p.id === "read" ? "Read and run, 0 to 5 min" : `${p.label}, ${p.sub}`,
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
      label:
        "Late at minute 48? Trim the unit tests first. Never cut the fixture, the mutation run or the five-number check.",
      tone: "red",
      step: 6,
    },
  ],
};

export default spec;
