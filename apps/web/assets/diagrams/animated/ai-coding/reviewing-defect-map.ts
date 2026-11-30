import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Reviewing AI-Written Code: where AI-written code fails most, by study. Study data only, never our measurements.
// Left: one vendor study, CodeRabbit "State of AI vs Human Code" (17 Dec 2025, 470 PRs, authorship inferred from
// markers), issues per PR for AI co-authored PRs against human ones. Values as the study words them; each bar is drawn
// at the stated figure ("about 8x" at 8, "over 3x" at 3, "nearly 2x" and "about 2x" at 2, "up to 2.74x" at 2.74).
// Right: other studies on other measures, not on the bar scale: Veracode (Jul 2025, updated Oct 2025), Spracklen et
// al. at USENIX Security (2025), GitClear (Feb 2025, search summary only) and the test-smell preprints (2024, summaries
// only). One hue for the single magnitude series; labels and values in ink (neutral).
const LABEL_X = 20;
const LABEL_W = 200;
const X0 = 230;
const PER_X = 50;
const ROW_Y = 72;
const ROW_STEP = 32;
const BAR_H = 24;

const ROWS: { id: string; label: string; x: number; value: string; step: number }[] = [
  { id: "all", label: "All issues", x: 1.7, value: "about 1.7x", step: 1 },
  { id: "io", label: "Excessive I/O", x: 8, value: "about 8x", step: 2 },
  { id: "readability", label: "Readability", x: 3, value: "over 3x", step: 2 },
  { id: "security", label: "Security", x: 2.74, value: "up to 2.74x", step: 2 },
  { id: "errors", label: "Error handling", x: 2, value: "nearly 2x", step: 2 },
  { id: "concurrency", label: "Concurrency", x: 2, value: "about 2x", step: 2 },
  { id: "deps", label: "Dependencies", x: 2, value: "about 2x", step: 2 },
  { id: "naming", label: "Naming", x: 2, value: "nearly 2x", step: 2 },
  { id: "logic", label: "Logic and correctness", x: 1.75, value: "about 1.75x", step: 2 },
];

const rowY = (i: number) => ROW_Y + i * ROW_STEP;
const barW = (x: number) => Math.round(x * PER_X);

const bars: LayoutShape[] = ROWS.flatMap((r, i): LayoutShape[] => [
  {
    id: `label-${r.id}`,
    type: "text",
    x: LABEL_X,
    y: rowY(i) + 2,
    w: LABEL_W,
    h: 20,
    label: r.label,
    tone: "neutral",
    step: r.step,
  },
  {
    id: `bar-${r.id}`,
    type: "box",
    x: X0,
    y: rowY(i),
    w: barW(r.x),
    h: BAR_H,
    tone: r.id === "all" ? "neutral" : "orange",
    fill: "pastel",
    highlight: r.id === "io" ? true : undefined,
    step: r.step,
  },
  {
    id: `value-${r.id}`,
    type: "text",
    x: X0 + barW(r.x) + 8,
    y: rowY(i) + 2,
    w: 100,
    h: 20,
    label: r.value,
    tone: "neutral",
    step: r.step,
  },
]);

const BASE_X = X0 + PER_X;
const CHART_BOTTOM = rowY(ROWS.length);

const OTHERS: { id: string; label: string; sub: string }[] = [
  { id: "veracode", label: "Security flaws: 45% of tests", sub: "Veracode, Jul 2025 (upd. Oct)" },
  { id: "usenix", label: "Invented packages: 19.7%", sub: "USENIX Security, 2025" },
  { id: "gitclear", label: "Duplicated blocks: up 8x", sub: "GitClear, Feb 2025, summary" },
  { id: "tests", label: "Tests that assert little", sub: "Test-smell preprints, 2024" },
];

const RIGHT_X = 750;
const RIGHT_W = 210;

const others: LayoutShape[] = OTHERS.map((o, i) => ({
  id: `other-${o.id}`,
  type: "box",
  x: RIGHT_X,
  y: ROW_Y + i * 70,
  w: RIGHT_W,
  h: 60,
  label: o.label,
  sub: o.sub,
  tone: "violet",
  step: 3,
}));

const FOOT_Y = CHART_BOTTOM + 30;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Where AI-written code fails most, by study",
  width: 980,
  height: FOOT_Y + 36,
  steps: [
    { title: "One study's headline: about 1.7x the issues per PR", covers: "CodeRabbit, Dec 2025" },
    { title: "The same study by category: excess I/O about 8x", covers: "CodeRabbit, Dec 2025" },
    { title: "Other studies, on other measures", covers: "2024 to 2025" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: LABEL_X,
      y: 10,
      w: 940,
      h: 22,
      label: "Study data, not our measurements. Each label names its study and date.",
      tone: "neutral",
      step: 1,
    },
    {
      id: "left-title",
      type: "text",
      x: LABEL_X,
      y: 40,
      w: 700,
      h: 22,
      label: "CodeRabbit, Dec 2025: issues per PR, AI co-authored against human",
      tone: "neutral",
      step: 1,
    },
    {
      id: "right-title",
      type: "text",
      x: RIGHT_X,
      y: 40,
      w: RIGHT_W,
      h: 22,
      label: "Other studies, other measures",
      tone: "violet",
      step: 3,
    },
    {
      id: "baseline",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [BASE_X, ROW_Y - 8],
        [BASE_X, CHART_BOTTOM],
      ],
      dashed: true,
      tone: "neutral",
      step: 1,
    },
    {
      id: "baseline-label",
      type: "text",
      x: BASE_X - 50,
      y: CHART_BOTTOM + 2,
      w: 100,
      h: 20,
      label: "human = 1x",
      tone: "neutral",
      step: 1,
    },
    ...bars,
    ...others,
    {
      id: "foot",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 940,
      h: 22,
      label:
        "Vendor studies, except USENIX (peer-reviewed) and the preprints. The page's table says which were opened.",
      tone: "neutral",
      step: 3,
    },
  ],
};

export default spec;
