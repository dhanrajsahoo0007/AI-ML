import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Two-Week Practice Plan: our recommended 14 days as a calendar, two weeks of seven days. Day 1 reads three guide
// pages; days 2 to 13 take the 12 scenarios in block order (build, debug and extend, review, data and LLM), with day
// 5 done without AI; day 14 repeats the weakest area. Each scenario day is one session of about 95 minutes (see
// practice-session-loop). Step N reveals block N. The two special days, no AI and the repeat, are highlighted.
const X0 = 20;
const CELL_W = 112;
const CELL_H = 72;
const GAP = 10;
const WEEK_Y = [58, 194];

type Day = { label: string; sub: string; tone: LayoutTone; step: number; highlight?: boolean };

const DAYS: Day[] = [
  { label: "Read three\nguide pages", sub: "Guide", tone: "neutral", step: 1 },
  { label: "Payment\nrule engine", sub: "Build", tone: "blue", step: 2 },
  { label: "Courier pay\ntracker", sub: "Build", tone: "blue", step: 2 },
  { label: "Peer\npayments app", sub: "Build, blank repo", tone: "blue", step: 2 },
  { label: "Invoice\npayment\nmatching", sub: "No AI", tone: "pink", step: 2, highlight: true },
  { label: "Order refund\nservice", sub: "Debug and extend", tone: "orange", step: 3 },
  { label: "Library app", sub: "Debug and extend", tone: "orange", step: 3 },
  { label: "Watchlist API\nbug hunt", sub: "Debug and extend", tone: "orange", step: 3 },
  { label: "Idempotent\nreminders", sub: "Debug and extend", tone: "orange", step: 3 },
  { label: "Review the AI\npull request", sub: "Review", tone: "violet", step: 4 },
  { label: "Cursor query\nround", sub: "Review", tone: "violet", step: 4 },
  { label: "LLM\ncategoriser\nservice", sub: "Data and LLM", tone: "teal", step: 5 },
  { label: "Record\nreconciliation", sub: "Data and LLM", tone: "teal", step: 5 },
  { label: "Repeat your\nweakest area", sub: "Repeat", tone: "green", step: 6, highlight: true },
];

const at = (i: number) => ({ x: X0 + (i % 7) * (CELL_W + GAP), y: WEEK_Y[Math.floor(i / 7)] });

const cells: LayoutShape[] = DAYS.flatMap((d, i) => {
  const { x, y } = at(i);
  return [
    {
      id: `day-${i + 1}-label`,
      type: "text" as const,
      x,
      y: y - 22,
      w: CELL_W,
      h: 18,
      label: `Day ${i + 1}`,
      tone: "neutral" as const,
      step: d.step,
    },
    {
      id: `day-${i + 1}`,
      type: "cell" as const,
      x,
      y,
      w: CELL_W,
      h: CELL_H,
      label: d.label,
      sub: d.sub,
      tone: d.tone,
      highlight: d.highlight,
      step: d.step,
    },
  ];
});

const weekLabel = (id: string, label: string, week: number, step: number): LayoutShape => ({
  id,
  type: "text",
  x: X0,
  y: WEEK_Y[week] - 50,
  w: 200,
  h: 20,
  label,
  tone: "neutral",
  step,
});

const BOTTOM = WEEK_Y[1] + CELL_H;

const spec: LayoutSpec = {
  kind: "layout",
  title: "The 14-day plan: our recommendation",
  width: 884,
  height: BOTTOM + 48,
  steps: [
    { title: "Day 1: the three guide pages and your set-up", covers: "read before you practise" },
    { title: "Days 2 to 5: build rounds, day 5 without AI", covers: "rules and money logic" },
    { title: "Days 6 to 9: debug and extend a service", covers: "code you did not write" },
    { title: "Days 10 and 11: review AI-written code", covers: "rank, prove, decide" },
    { title: "Days 12 and 13: data and LLM features", covers: "records and model calls" },
    { title: "Day 14: repeat your weakest area", covers: "your lowest score sheet" },
  ],
  shapes: [
    weekLabel("week-1", "Week 1", 0, 1),
    weekLabel("week-2", "Week 2", 1, 3),
    ...cells,
    {
      id: "foot",
      type: "text",
      x: X0,
      y: BOTTOM + 16,
      w: 844,
      h: 20,
      label:
        "Our recommendation. One scenario per day, each a session of about 95 minutes, scored with the same sheet.",
      tone: "neutral",
      step: 1,
    },
  ],
};

export default spec;
