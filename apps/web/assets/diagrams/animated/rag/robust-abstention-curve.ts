import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_COST } from "@/components/diagrams/presets/rag-scale";

// The abstention trade-off (page rag-robustness-evaluation, "Technical mechanics"). One threshold t on the answer
// check's support score decides when the system says "not found". Sweeping t traces a curve: x = false-abstention rate
// (abstentions on answerable cases ÷ answerable cases), y = abstention rate on unanswerable cases. Then two operating
// points are priced at the archive's traffic.
//
// Local constants (ILLUSTRATIVE; none is in a preset):
// - Test cases, as in the test-set page's strata (ts-strata.ts, local there too): per source 30 unanswerable and
//   110 single-hop + 40 multi-hop answerable; × 5 sources = 150 unanswerable, 750 answerable. Permission cases are
//   scored on their own.
// - CURVE: abstentions at each threshold, counted on one run (the gate's score is logged, t is applied afterwards):
//   t 0.3: 3 of 750 false (0.4%), 60 of 150 right (40%) · t 0.5: 15 (2.0%), 114 (76%) · t 0.7: 60 (8.0%), 135 (90%)
//   · t 0.9: 225 (30%), 147 (98%). t = 0 never abstains (0, 0); t = 1 always does (100%, 100%), off the chart.
// - UNANSWERABLE_SHARE = 3% of searched questions in production.
// Working (SCALE_COST.searchedPerDay = 700,000): unanswerable 700,000 × 3% = 21,000; answerable 679,000.
// - t 0.5: wrong answers 21,000 × (1 − 0.76) = 5,040; false abstentions 679,000 × 0.02 = 13,580; all abstentions
//   21,000 × 0.76 + 13,580 = 29,540 = 4.2% of 700,000 (agentic-rag sizes its gate at 4%, 28,000 a day).
// - t 0.7: wrong 21,000 × 0.10 = 2,100; false 679,000 × 0.08 = 54,320.
// - Moving 0.5 → 0.7: 5,040 − 2,100 = 2,940 fewer wrong answers for 54,320 − 13,580 = 40,740 more false abstentions;
//   40,740 ÷ 2,940 = 13.9, so it pays only if one wrong answer costs more than 13.9 false abstentions.
// - Margins (95%, normal approximation): 0.76 on 150 → 1.96 × sqrt(0.76 × 0.24 ÷ 150) = ±6.8 points; 0.02 on 750 →
//   ±1.0 point.
// Steps: 1 the axes, the test cases and the two extremes · 2 the curve from one run · 3 the operating point t = 0.5,
// priced a day · 4 a stricter t = 0.7 and the break-even ratio.
// Geometry (880 wide): plot x 90-490 (0-32% false abstention), y 50-300 (0-100%); right panel x 540-864: cases y 50,
// note y 112, operating point y 164, its cells y 224, stricter label y 290, its cells y 322, trade-off text y 388.
// Tones (RAG_TONE): curve and thresholds lime (a score), test cases orange (questions), wrong answers red, false
// abstentions neutral. One highlight: the operating point t = 0.5.

const SOURCES = SCALE_CORPUS.sources.length; // 5
const UNANSWERABLE = SOURCES * 30; // 150
const ANSWERABLE = SOURCES * (110 + 40); // 750
const CURVE = [
  { t: 0.3, falseAbs: 3, rightAbs: 60 },
  { t: 0.5, falseAbs: 15, rightAbs: 114 },
  { t: 0.7, falseAbs: 60, rightAbs: 135 },
  { t: 0.9, falseAbs: 225, rightAbs: 147 },
] as const;
const UNANSWERABLE_SHARE = 0.03;

const far = (p: (typeof CURVE)[number]) => p.falseAbs / ANSWERABLE;
const abr = (p: (typeof CURVE)[number]) => p.rightAbs / UNANSWERABLE;
const day = SCALE_COST.searchedPerDay; // 700,000
const unansDay = day * UNANSWERABLE_SHARE; // 21,000
const ansDay = day - unansDay; // 679,000
const wrong = (p: (typeof CURVE)[number]) => Math.round(unansDay * (1 - abr(p)));
const falseDay = (p: (typeof CURVE)[number]) => Math.round(ansDay * far(p));
const OP = CURVE[1]; // t = 0.5
const STRICT = CURVE[2]; // t = 0.7
const fewerWrong = wrong(OP) - wrong(STRICT); // 2,940
const moreFalse = falseDay(STRICT) - falseDay(OP); // 40,740
const breakEven = moreFalse / fewerWrong; // 13.9
const moe = (p: number, n: number) => 1.96 * Math.sqrt((p * (1 - p)) / n) * 100;
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

const PLOT = { x: 90, y: 50, w: 400, h: 250, xMax: 0.32 } as const;
const px = (f: number) => Math.round(PLOT.x + (f / PLOT.xMax) * PLOT.w);
const py = (a: number) => Math.round(PLOT.y + PLOT.h - a * PLOT.h);

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  step: number,
  tone: LayoutTone = RAG_TONE.infra,
  h = 20
): LayoutShape => ({ id, type: "text", x, y, w, h, label, tone, step });

const shapes: LayoutShape[] = [
  // Axes and ticks
  {
    id: "y-axis",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [PLOT.x, PLOT.y + PLOT.h],
      [PLOT.x, PLOT.y - 14],
    ],
    head: true,
    step: 1,
  },
  {
    id: "x-axis",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [PLOT.x, PLOT.y + PLOT.h],
      [PLOT.x + PLOT.w + 20, PLOT.y + PLOT.h],
    ],
    head: true,
    step: 1,
  },
  ...[0, 0.5, 1].map((v) => text(`yt${v}`, PLOT.x - 50, py(v) - 10, 44, pct(v), 1)),
  ...[0, 0.1, 0.2, 0.3].map((v) => text(`xt${v}`, px(v) - 22, PLOT.y + PLOT.h + 6, 44, pct(v), 1)),
  text("y-title", 4, 14, 300, "Abstains on unanswerable cases", 1),
  text("x-title", PLOT.x, PLOT.y + PLOT.h + 30, PLOT.w, "False abstention: abstains on answerable cases", 1),
  { id: "p0", type: "circle", x: px(0), y: py(0), w: 12, tone: RAG_TONE.rank, step: 1 },
  text("p0-l", px(0) + 10, py(0) - 28, 150, "t = 0: never abstain", 1, RAG_TONE.rank),
  text(
    "p1-l",
    px(0.18) - 20,
    PLOT.y + 112,
    210,
    "t = 1: always abstain\n(100%, 100%), off the chart",
    1,
    RAG_TONE.rank,
    40
  ),
  // Test cases
  {
    id: "cases",
    type: "box",
    x: 540,
    y: 50,
    w: 324,
    h: 52,
    label: `${UNANSWERABLE} unanswerable · ${ANSWERABLE} answerable`,
    sub: "the archive's searched test cases",
    tone: RAG_TONE.query,
    fill: "pastel",
    step: 1,
  },
  // Step 2: the curve from one run
  {
    id: "curve",
    type: "path",
    x: 0,
    y: 0,
    points: [[px(0), py(0)], ...CURVE.map((p): [number, number] => [px(far(p)), py(abr(p))])],
    smooth: true,
    tone: RAG_TONE.rank,
    weight: 0.7,
    step: 2,
  },
  text(
    "run",
    540,
    112,
    324,
    "One run gives the whole curve:\nlog the check's score, sweep t afterwards",
    2,
    RAG_TONE.infra,
    40
  ),
];

const LABEL_AT: Record<number, [number, number]> = {
  0.3: [12, -10],
  0.5: [12, -2],
  0.7: [10, 4],
  0.9: [-62, 10],
};
CURVE.forEach((p, i) => {
  const step = p === OP ? 3 : 2;
  const [dx, dy] = LABEL_AT[p.t];
  shapes.push(
    {
      id: `pt${i}`,
      type: "circle",
      x: px(far(p)),
      y: py(abr(p)),
      w: 12,
      tone: RAG_TONE.rank,
      fill: "pastel",
      highlight: p === OP ? true : undefined,
      step,
    },
    text(`pt${i}-l`, px(far(p)) + dx, py(abr(p)) + dy, 56, `t = ${p.t}`, step, RAG_TONE.rank)
  );
});

const pair = (id: string, y: number, p: (typeof CURVE)[number], step: number): LayoutShape[] => [
  {
    id: `${id}-w`,
    type: "cell",
    x: 540,
    y,
    w: 158,
    h: 54,
    label: `${fmt(wrong(p))}\nwrong answers`,
    tone: RAG_TONE.failure,
    fill: "pastel",
    step,
  },
  {
    id: `${id}-f`,
    type: "cell",
    x: 706,
    y,
    w: 158,
    h: 54,
    label: `${fmt(falseDay(p))}\nfalse abstentions`,
    tone: RAG_TONE.infra,
    fill: "soft",
    step,
  },
];

shapes.push(
  {
    id: "op",
    type: "box",
    x: 540,
    y: 164,
    w: 324,
    h: 52,
    label: `t = ${OP.t}: abstains on ${pct(abr(OP))} (±${moe(abr(OP), UNANSWERABLE).toFixed(1)})`,
    sub: `false abstention ${pct(far(OP), 1)} (±${moe(far(OP), ANSWERABLE).toFixed(1)}); a day at the archive:`,
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 3,
  },
  ...pair("op", 224, OP, 3),
  text("strict", 540, 290, 324, `Stricter, t = ${STRICT.t}, a day:`, 4),
  ...pair("st", 322, STRICT, 4),
  text(
    "trade",
    540,
    388,
    324,
    `−${fmt(fewerWrong)} wrong for +${fmt(moreFalse)} false abstentions:\npays only if one wrong answer costs\nmore than ${breakEven.toFixed(1)} false abstentions`,
    4,
    RAG_TONE.infra,
    56
  )
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "The abstention trade-off",
  width: 880,
  height: 452,
  shapes,
  steps: [
    { title: "Two rates and two extremes" },
    { title: "Sweep the threshold: one run, one curve" },
    { title: `Pick t = ${OP.t} and price it at 700,000 questions a day` },
    { title: `A stricter t = ${STRICT.t}: fewer wrong answers, many more abstentions` },
  ],
};

export default spec;
