import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Company Formats: when each company's format first appears in our research, by quarter (columns) and by the kind of
// source (lanes). Each name sits in the quarter of its earliest dated item in research/*.md:
//   Amazon ban 14 Mar 2025; Zapier May 2025; Canva 11 Jun 2025; Cursor 12 Jun 2025; Anthropic 10 Jul 2025;
//   Meta 29 Jul 2025 (404 Media); Instacart Oct 2025 (Karat round); Shopify Dec 2025; Ramp Jan 2026;
//   Amazon assessment Jan 2026; Coinbase Mar 2026 (one guide); DoorDash about 19 Mar 2026; Stripe Apr 2026;
//   Cognition 2 Apr 2026; Datadog Apr 2026 report, official page 13 May 2026; Google 7 to 8 May 2026;
//   Robinhood Jun 2026; Scale AI Jul 2026; Brex Aug 2026; Atlassian Oct 2026; Bloomberg Nov 2026.
// No first date: LinkedIn and Rippling (undated candidate reports; Rippling's 22 were collected 2 Nov 2026), Glean,
// OpenAI (official guide, current). Steps walk through time: 2025, then each half of 2026.
const LABEL_X = 20;
const LABEL_W = 140;
const COL_X = 170;
const COL_W = 84;
const COL_STEP = 90;
const YEAR_GAP = 10;
const LANE_Y = 72;
const LANE_H = 58;
const LANE_GAP = 8;

const QUARTERS = ["Q1", "Q2", "Q3", "Q4", "Q1", "Q2", "Q3", "Q4"];
const stepOf = (q: number) => (q < 4 ? 1 : q < 6 ? 2 : 3);
const colX = (q: number) => COL_X + q * COL_STEP + (q >= 4 ? YEAR_GAP : 0);

const LANES: { id: string; label: string; sub: string; tone: LayoutTone; cells: Record<number, string> }[] = [
  {
    id: "official",
    label: "Official",
    sub: "a policy or a round",
    tone: "green",
    cells: { 1: "Zapier,\nCanva", 4: "DoorDash", 5: "Google,\nDatadog" },
  },
  { id: "press", label: "Press", sub: "news or a CEO quote", tone: "blue", cells: { 2: "Meta", 5: "Cognition" } },
  {
    id: "reports",
    label: "Candidates",
    sub: "first dated report",
    tone: "orange",
    cells: {
      3: "Instacart,\nShopify",
      4: "Ramp,\nCoinbase,\nAmazon OA",
      5: "Stripe",
      6: "Scale AI,\nBrex",
      7: "Atlassian,\nBloomberg",
    },
  },
  {
    id: "noai",
    label: "No AI by default",
    sub: "or a reported ban",
    tone: "violet",
    cells: { 0: "Amazon\nban", 1: "Cursor\nscreens", 2: "Anthropic", 5: "Robinhood" },
  },
];

const laneY = (i: number) => LANE_Y + i * (LANE_H + LANE_GAP);
const BOTTOM = laneY(LANES.length) - LANE_GAP;
const DIVIDER_X = colX(4) - YEAR_GAP / 2 - 3;

const quarterLabels: LayoutShape[] = QUARTERS.map((q, i) => ({
  id: `quarter-${i}`,
  type: "text",
  x: colX(i),
  y: 44,
  w: COL_W,
  h: 20,
  label: q,
  tone: "neutral",
  step: stepOf(i),
}));

const laneLabels: LayoutShape[] = LANES.map((l, i) => ({
  id: `lane-${l.id}`,
  type: "box",
  x: LABEL_X,
  y: laneY(i),
  w: LABEL_W,
  h: LANE_H,
  label: l.label,
  sub: l.sub,
  tone: l.tone,
  fill: "pastel",
  step: 1,
}));

const cells: LayoutShape[] = LANES.flatMap((l, li) =>
  Object.entries(l.cells).map(([q, text]) => ({
    id: `${l.id}-q${q}`,
    type: "cell" as const,
    x: colX(Number(q)),
    y: laneY(li),
    w: COL_W,
    h: LANE_H,
    label: text,
    tone: l.tone,
    step: stepOf(Number(q)),
  }))
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "When each format first appears in our research",
  width: 904,
  height: BOTTOM + 66,
  steps: [
    { title: "2025: bans, policies and the first rounds", covers: "Amazon, Canva, Meta, Instacart, Shopify" },
    { title: "First half of 2026: the official posts", covers: "DoorDash, Google, Datadog, Stripe" },
    { title: "Second half of 2026: more candidate reports", covers: "Scale AI, Brex, Atlassian, Bloomberg" },
  ],
  shapes: [
    {
      id: "year-2025",
      type: "text",
      x: colX(0),
      y: 16,
      w: colX(3) + COL_W - colX(0),
      h: 22,
      label: "2025",
      tone: "neutral",
      step: 1,
    },
    {
      id: "year-2026",
      type: "text",
      x: colX(4),
      y: 16,
      w: colX(7) + COL_W - colX(4),
      h: 22,
      label: "2026",
      tone: "neutral",
      step: 2,
    },
    {
      id: "divider",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [DIVIDER_X, 16],
        [DIVIDER_X, BOTTOM],
      ],
      dashed: true,
      tone: "neutral",
      step: 2,
    },
    ...quarterLabels,
    ...laneLabels,
    ...cells,
    {
      id: "foot-undated",
      type: "text",
      x: LABEL_X,
      y: BOTTOM + 10,
      w: 864,
      h: 20,
      label: "No first date in our research: LinkedIn and Rippling (candidate reports), Glean, and OpenAI's guide.",
      tone: "neutral",
      step: 3,
    },
    {
      id: "foot-rule",
      type: "text",
      x: LABEL_X,
      y: BOTTOM + 34,
      w: 864,
      h: 20,
      label: "Each name sits in the quarter of its earliest dated report. OA: online assessment.",
      tone: "neutral",
      step: 1,
    },
  ],
};

export default spec;
