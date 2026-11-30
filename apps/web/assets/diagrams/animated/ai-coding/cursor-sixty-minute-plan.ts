import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// The cursor query round's 60 minutes, from the dossier's budget: 6 to read the README and run the tests, then the
// parts in scenario.json (12 + 12 + 18 + 12). Part 4 ends with the one checks/ run. Widths are to scale, as in
// sixty-minute-plan.ts: 12 units per minute from x = 50, minus a 2-unit gap so boxes never touch.
const X0 = 50;
const PER_MIN = 12;
const BAR_Y = 44;
const BAR_H = 64;

const PHASES = [
  { id: "read", label: "Read", sub: "0 to 6", from: 0, to: 6, tone: "neutral" },
  { id: "p1", label: "Part 1: RK-41", sub: "6 to 18 min", from: 6, to: 18, tone: "blue" },
  { id: "p2", label: "Part 2: keyset", sub: "18 to 30 min", from: 18, to: 30, tone: "orange" },
  { id: "p3", label: "Part 3: review PR #57", sub: "30 to 48 min", from: 30, to: 48, tone: "violet" },
  { id: "p4", label: "Part 4: INC-2291", sub: "48 to 60 min", from: 48, to: 60, tone: "teal" },
] as const;

const NOTES = [
  "0 to 6: run the tests, read cursor.py and statements.py, list the PR's claims, ask about ties and old tokens.",
  "Part 1, debugging by reading: trace the loop on paper with three rows, fix both cursor bugs, prove it with tests.",
  "Part 2, extending: order_by and limit with an id tie-break; tokens that name the last row; version 1 for a page.",
  "Part 3, reviewing: test each claim with a write between open and read; rank; fix the three blockers.",
  "Part 4, explaining: find the export's own paging, write the timeline, page by key; then run checks/ once.",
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
  title: "Cursor query round: the 60-minute plan",
  width: 820,
  height: CUT_Y + 40,
  steps: PHASES.map((p) => ({ title: `${p.label}, ${p.sub}`, covers: p.id === "read" ? "the claims list" : p.label })),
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
        "Late at minute 48? Leave F4 to F6 as comments. Never cut a blocker's failing test, the timeline or the verdict.",
      tone: "red",
      step: 5,
    },
  ],
};

export default spec;
