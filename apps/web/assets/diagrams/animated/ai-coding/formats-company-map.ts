import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Company Formats: every company in our research placed by tooling model (columns) and by how well its format is
// confirmed (rows), as of November 2026. Facts and reliability come from research/formats.md, scenarios-first-pass.md,
// fintech-real-work.md and service-debugging.md; the page's tables carry the detail and the sources. Amazon appears
// twice on purpose: a reported ban on AI in interviews (press) and candidate reports of AI-assisted assessments.
// Step N reveals row N. The busiest cell, platform assistants with several reports, is highlighted.
const LABEL_X = 20;
const LABEL_W = 170;
const COL_X = 200;
const COL_W = 160;
const COL_GAP = 8;
const HEAD_Y = 44;
const HEAD_H = 52;
const ROW_Y = 106;
const ROW_H = 64;
const ROW_GAP = 8;

const COLUMNS: { id: string; label: string; sub: string; tone: LayoutTone }[] = [
  { id: "platform", label: "Platform assistant", sub: "the company picks models", tone: "blue" },
  { id: "own", label: "Your own IDE and AI", sub: "your tools, screen shared", tone: "teal" },
  { id: "unknown", label: "Set-up not reported", sub: "AI allowed or named", tone: "neutral" },
  { id: "noai", label: "No AI by default", sub: "unless they say so", tone: "violet" },
];

type ColumnId = "platform" | "own" | "unknown" | "noai";

const ROWS: { id: string; label: string; sub: string; cells: Partial<Record<ColumnId, string>> }[] = [
  {
    id: "official",
    label: "Official",
    sub: "the company says so",
    cells: {
      platform: "Google pilot",
      own: "Canva,\nDoorDash",
      unknown: "Datadog, OpenAI,\nZapier",
      noai: "Anthropic,\nRobinhood",
    },
  },
  {
    id: "press",
    label: "Press",
    sub: "a news report or quote",
    cells: { platform: "Meta", unknown: "Cognition", noai: "Amazon (ban),\nCursor screens" },
  },
  {
    id: "several",
    label: "Several reports",
    sub: "from candidates",
    cells: {
      platform: "Rippling, Instacart,\nLinkedIn, Atlassian,\nAmazon assessments",
      own: "Shopify, Ramp",
      unknown: "Scale AI",
    },
  },
  {
    id: "few",
    label: "One or two reports",
    sub: "or reports conflict",
    cells: { platform: "Stripe\n(conflicting)", own: "Brex, Glean", unknown: "Coinbase,\nBloomberg" },
  },
];

const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);
const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);

const headers: LayoutShape[] = COLUMNS.map((c, i) => ({
  id: `head-${c.id}`,
  type: "box",
  x: colX(i),
  y: HEAD_Y,
  w: COL_W,
  h: HEAD_H,
  label: c.label,
  sub: c.sub,
  tone: c.tone,
  fill: "pastel",
  step: 1,
}));

const rowLabels: LayoutShape[] = ROWS.map((r, i) => ({
  id: `row-${r.id}`,
  type: "box",
  x: LABEL_X,
  y: rowY(i),
  w: LABEL_W,
  h: ROW_H,
  label: r.label,
  sub: r.sub,
  tone: "neutral",
  step: i + 1,
}));

const cells: LayoutShape[] = ROWS.flatMap((r, ri) =>
  COLUMNS.flatMap((c, ci) => {
    const text = r.cells[c.id as ColumnId];
    if (!text) return [];
    const cell: LayoutShape = {
      id: `${r.id}-${c.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: c.tone,
      highlight: r.id === "several" && c.id === "platform" ? true : undefined,
      step: ri + 1,
    };
    return [cell];
  })
);

const FOOT_Y = rowY(ROWS.length) + 6;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Companies by tooling model and by how well the format is confirmed",
  width: 884,
  height: FOOT_Y + 34,
  steps: [
    { title: "Official: the company says so", covers: "Google, Canva, DoorDash, Datadog and policies" },
    { title: "Press: a news report or a quote", covers: "Meta, Cognition, Amazon's ban, Cursor" },
    { title: "Several candidate reports", covers: "the largest group: platform assistants" },
    { title: "One or two reports, or conflicting", covers: "Stripe, Brex, Glean, Coinbase, Bloomberg" },
  ],
  shapes: [
    {
      id: "head-note",
      type: "text",
      x: LABEL_X,
      y: 12,
      w: 844,
      h: 22,
      label: "Columns: how the AI is provided. Rows: how well the format is confirmed. As of November 2026.",
      tone: "neutral",
      step: 1,
    },
    ...headers,
    ...rowLabels,
    ...cells,
    {
      id: "foot",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 844,
      h: 22,
      label: "Amazon sits in two cells: a reported ban in interviews, and AI-assisted assessments candidates report.",
      tone: "neutral",
      step: 4,
    },
  ],
};

export default spec;
