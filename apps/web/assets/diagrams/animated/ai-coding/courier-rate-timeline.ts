import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// One courier's deliveries and rate changes in the sample feed (starter/data/events.jsonl), and which rate bills
// which delivery. Cleo starts at 21.30 an hour. Cards are in the order the work happened (start times, all +00:00);
// under each is the feed line that brought it, which is the order the tracker saw it.
//   line 10 LK-2003 Fri 09:30-10:15 (45 min)  billed 21.30: 15.975
//   line 13 LK-2006 Fri 12:30-12:45 (15 min)  billed 21.30:  5.325
//   line 18 LK-2011 Fri 16:00-16:45 (45 min)  billed 21.30: 15.975
//   line 21 payout up to Sat 00:00 (pays the three above)
//   line 24 rate 22.40 effective Fri 12:00 (back-dated: two charges above started after it)
//   line 28 LK-2015 Fri 14:00-14:45 (45 min), sent late: 22.40: 16.80
//   line 29 LK-2016 Sat 10:00-10:15 (15 min): 22.40: 5.60
// Cleo's exact total 59.675 -> 59.68 (checks/test_report.py). Trap t4-reprice-history prices LK-2006 and LK-2011 at
// 22.40 too (5.60 + 16.80, 1.10 more): 60.775 -> 60.78.
const CARD_W = 120;
const CARD_Y = 66;
const CARD_H = 52;
const LINE_Y = 124;
const RATE_Y = 148;
const KEPT_Y = 192;
const NOON_X = 162;
const RUN_X = 598;

const JOBS = [
  { id: "2003", x: 20, when: "Fri 09:30, 45 min", line: 10, rate: "21.30: 15.975", step: 1, tone: "blue" },
  { id: "2006", x: 184, when: "Fri 12:30, 15 min", line: 13, rate: "21.30: 5.325", step: 1, tone: "blue" },
  { id: "2015", x: 320, when: "Fri 14:00, 45 min", line: 28, rate: "22.40: 16.80", step: 4, tone: "teal" },
  { id: "2011", x: 456, when: "Fri 16:00, 45 min", line: 18, rate: "21.30: 15.975", step: 1, tone: "blue" },
  { id: "2016", x: 620, when: "Sat 10:00, 15 min", line: 29, rate: "22.40: 5.60", step: 4, tone: "teal" },
] as const;

const jobShapes: LayoutShape[] = JOBS.flatMap((j) => [
  {
    id: `card-${j.id}`,
    type: "box",
    x: j.x,
    y: CARD_Y,
    w: CARD_W,
    h: CARD_H,
    label: `LK-${j.id}`,
    sub: j.when,
    tone: j.tone as LayoutTone,
    step: j.step,
  },
  {
    id: `line-${j.id}`,
    type: "text",
    x: j.x,
    y: LINE_Y,
    w: CARD_W,
    h: 18,
    label: `feed line ${j.line}`,
    tone: "neutral",
    step: j.step,
  },
  {
    id: `rate-${j.id}`,
    type: "cell",
    x: j.x,
    y: RATE_Y,
    w: CARD_W,
    h: 36,
    label: j.rate,
    tone: j.tone as LayoutTone,
    highlight: j.step === 4 ? true : undefined,
    step: j.step,
  },
]);

const kept = (id: string, x: number): LayoutShape => ({
  id,
  type: "cell",
  x,
  y: KEPT_Y,
  w: CARD_W,
  h: 30,
  label: "kept: 21.30",
  tone: "green",
  highlight: true,
  step: 3,
});

const note = (id: string, y: number, label: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "text",
  x: 20,
  y,
  w: 720,
  h: 22,
  label,
  tone,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Which rate bills which delivery: Cleo's weekend",
  width: 760,
  height: 348,
  steps: [
    { title: "Friday: three jobs billed at 21.30, then paid", covers: "feed lines 10 to 21" },
    { title: "Line 24: a raise back-dated to Friday noon", covers: "set_rate" },
    { title: "Charges already made keep their rate", covers: "history never re-priced" },
    { title: "Jobs recorded later use the rate at their start", covers: "rate_at(start)" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: 20,
      y: 8,
      w: 720,
      h: 22,
      label: "Cleo, 21.30 an hour: her deliveries in the order the work happened, with the feed line that sent each",
      tone: "neutral",
      step: 1,
    },
    {
      id: "run-mark",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [RUN_X, 58],
        [RUN_X, 226],
      ],
      dashed: true,
      tone: "neutral",
      step: 1,
    },
    {
      id: "run-label",
      type: "text",
      x: RUN_X - 70,
      y: 34,
      w: 140,
      h: 20,
      label: "line 21: run, Sat 00:00",
      tone: "neutral",
      step: 1,
    },
    ...jobShapes,
    {
      id: "noon-mark",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [NOON_X, 58],
        [NOON_X, 226],
      ],
      dashed: true,
      tone: "teal",
      step: 2,
    },
    {
      id: "noon-label",
      type: "text",
      x: NOON_X - 90,
      y: 34,
      w: 180,
      h: 20,
      label: "22.40 from Fri 12:00",
      tone: "teal",
      highlight: true,
      step: 2,
    },
    note(
      "note-arrive",
      238,
      "Line 24 arrives after the Saturday 00:00 run: Finance back-dates Cleo's raise to Friday noon.",
      "teal",
      2
    ),
    kept("kept-2006", 184),
    kept("kept-2011", 456),
    note(
      "note-kept",
      264,
      "LK-2006 and LK-2011 started after noon but were billed before line 24, so their charges keep 21.30.",
      "green",
      3
    ),
    note(
      "note-t4",
      290,
      "Re-pricing them from the history (trap t4) adds 1.10: the report would show Cleo at 60.78, not 59.68.",
      "red",
      3
    ),
    note(
      "note-late",
      316,
      "Sent after line 24, each is billed at the rate in force when it started. Cleo: 59.675, reported as 59.68.",
      "teal",
      4
    ),
  ],
};

export default spec;
