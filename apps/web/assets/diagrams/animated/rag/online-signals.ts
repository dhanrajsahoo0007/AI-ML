import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The live signals of a RAG system at the archive's traffic (page rag-online-evaluation-and-feedback, "Core
// concepts"). One row per signal: what it is, how many arrive a day, a bar on a log scale, and what else it can mean.
// The last row is the judged sample, the only row that is a random sample.
//
// Steps (four): 1 explicit signals (the user says it) · 2 implicit signals (the user does it) · 3 what each signal can
// also mean (its bias) · 4 the judged sample for comparison, with the footnote.
//
// Numbers. Traffic from SCALE_TRAFFIC.perDay = 1,000,000 questions a day; searched = SCALE_COST.searchedPerDay =
// 700,000. Judged sample = SCALE_COST.judgedPerDay = 10,000 a day, SCALE_COST.judgePerDay = 65.3 USD a day.
// Local constants (ILLUSTRATIVE response rates; no published source found for any of them):
//   thumbs up 1.4% → 14,000 · thumbs down 0.6% → 6,000 · problem report 0.1% → 1,000 (explicit 21,000, 2.1%)
//   citation click 8% of searched answers → 56,000 · copy 15% → 150,000 · re-ask of a similar question within
//   5 minutes 6% → 60,000 · escalation to a person 1.5% → 15,000 (implicit 281,000, 13.4 times the explicit)
//   leave with no action 40% → 400,000 (not counted as implicit feedback).
// Facts behind the "also means" column: trust bias in clicks (Joachims et al., SIGIR 2005); good abandonment (Li,
// Huffman and Tokuda, SIGIR 2009); a similar query within about five minutes implies dissatisfaction (Hassan
// Awadallah et al., CIKM 2013). Checked 2026-12-02; see the page's NOTES.md.
//
// Geometry (880 × 620): header y 16; explicit group y 52–224 with rows y 80 + 46 i; implicit group y 238–502 with rows
// y 266 + 46 i; judged row y 516; footnote y 568. Columns: signal box x 16 (w 200), per-day cell x 228 (w 96), bar x 336
// (up to 230 wide, log scale from 10^2.7 to 10^5.7), "also means" text x 578 (w 286). Rows 40 tall.
// Tones: explicit signals lime (ratings are scores), implicit neutral (behaviour), the judge green. One highlight: the
// thumbs-down row, the signal teams most often misread as a failure rate.

const DAY = SCALE_TRAFFIC.perDay;
const SEARCHED = SCALE_COST.searchedPerDay;

const EXPLICIT = [
  {
    id: "up",
    label: "Thumbs up",
    n: DAY * 0.014,
    sub: "1.4%",
    means: "Selection: few people click it,\nand they are not a sample",
  },
  {
    id: "down",
    label: "Thumbs down",
    n: DAY * 0.006,
    sub: "0.6%",
    means: "A wrong answer, or a policy the\nuser dislikes; the angriest click",
  },
  {
    id: "report",
    label: "Problem report",
    n: DAY * 0.001,
    sub: "0.1%",
    means: "Clearest and rarest; often a\nmissing document, not a bad answer",
  },
] as const;

const IMPLICIT = [
  {
    id: "cite",
    label: "Citation click",
    n: SEARCHED * 0.08,
    sub: "8% of searched",
    means: "Trust bias: the first citation is\nclicked because it is first",
  },
  {
    id: "copy",
    label: "Copy the answer",
    n: DAY * 0.15,
    sub: "15%",
    means: "Useful text, or evidence\nfor a complaint",
  },
  {
    id: "reask",
    label: "Re-ask in 5 minutes",
    n: DAY * 0.06,
    sub: "6%",
    means: "Dissatisfied, or a planned\nfollow-up question",
  },
  {
    id: "escalate",
    label: "Escalate to a person",
    n: DAY * 0.015,
    sub: "1.5%",
    means: "A strong failure sign, unless the\nquestion always needs a person",
  },
  {
    id: "leave",
    label: "Leave, no action",
    n: DAY * 0.4,
    sub: "40%",
    means: "Good abandonment (the answer was\nenough), or the user gave up",
  },
] as const;

const COL = { signal: 16, signalW: 200, n: 228, nW: 96, bar: 336, barMax: 230, means: 578, meansW: 286 } as const;
const H = 40;
const LOG_LO = 2.7;
const LOG_HI = 5.7;
const barW = (n: number) => Math.round((COL.barMax * (Math.log10(n) - LOG_LO)) / (LOG_HI - LOG_LO));

type Row = { id: string; label: string; n: number; sub: string; means: string };

const row = (
  r: Row,
  y: number,
  tone: LayoutShape["tone"],
  fill: LayoutShape["fill"],
  step: number,
  highlight = false
): LayoutShape[] => [
  {
    id: `sig-${r.id}`,
    type: "box",
    x: COL.signal,
    y,
    w: COL.signalW,
    h: H,
    label: r.label,
    tone,
    fill,
    highlight: highlight || undefined,
    step,
  },
  { id: `n-${r.id}`, type: "cell", x: COL.n, y, w: COL.nW, h: H, label: fmt(r.n), sub: r.sub, tone, step, quiet: true },
  {
    id: `bar-${r.id}`,
    type: "cell",
    x: COL.bar,
    y: y + 8,
    w: barW(r.n),
    h: H - 16,
    tone,
    fill: "pastel",
    step,
    quiet: true,
  },
  {
    id: `means-${r.id}`,
    type: "text",
    x: COL.means,
    y,
    w: COL.meansW,
    h: H,
    label: r.means,
    tone: RAG_TONE.infra,
    step: 3,
    quiet: true,
  },
];

const explicitY = (i: number) => 80 + i * 46;
const implicitY = (i: number) => 266 + i * 46;
const JUDGED_Y = 516;

const shapes: LayoutShape[] = [
  { id: "h-signal", type: "text", x: COL.signal, y: 16, w: COL.signalW, h: 28, label: "Signal", tone: RAG_TONE.infra },
  { id: "h-n", type: "text", x: COL.n, y: 16, w: COL.nW, h: 28, label: "Per day", tone: RAG_TONE.infra },
  {
    id: "h-bar",
    type: "text",
    x: COL.bar,
    y: 16,
    w: COL.barMax,
    h: 28,
    label: "Volume, log scale",
    tone: RAG_TONE.infra,
  },
  {
    id: "h-means",
    type: "text",
    x: COL.means,
    y: 16,
    w: COL.meansW,
    h: 28,
    label: "What it can also mean",
    tone: RAG_TONE.infra,
    step: 3,
  },
  ...EXPLICIT.flatMap((r, i) => row(r, explicitY(i), RAG_TONE.rank, "pastel", 1, r.id === "down")),
  ...IMPLICIT.flatMap((r, i) => row(r, implicitY(i), RAG_TONE.infra, "soft", 2)),
  ...row(
    {
      id: "judged",
      label: "Judged sample",
      n: SCALE_COST.judgedPerDay,
      sub: `${Math.round(SCALE_COST.judgeSampleShare * 100)}%, random`,
      means: `Unbiased by design: a random\nsample, ${Math.round(SCALE_COST.judgePerDay)} USD a day to judge`,
    },
    JUDGED_Y,
    RAG_TONE.answer,
    "pastel",
    4
  ).map((s) => (s.id === "means-judged" ? { ...s, step: 4 } : s)),
  {
    id: "foot",
    type: "text",
    x: 16,
    y: 568,
    w: 848,
    h: 40,
    label: `Per day at ${fmt(DAY)} questions (${fmt(SEARCHED)} searched). Response rates are illustrative.\nSignals point at failures to review; only the judged sample estimates a rate.`,
    tone: RAG_TONE.infra,
    step: 4,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Live signals of a RAG system, by volume and meaning",
  width: 880,
  height: 620,
  groups: [
    { id: "g-explicit", title: "Explicit: the user says it", tone: RAG_TONE.rank, x: 8, y: 52, w: 864, h: 172 },
    { id: "g-implicit", title: "Implicit: the user does it", tone: RAG_TONE.infra, x: 8, y: 238, w: 864, h: 264 },
  ],
  shapes,
  steps: [
    { title: "Explicit signals: clear and rare" },
    { title: "Implicit signals: common and ambiguous" },
    { title: "What each signal can also mean" },
    { title: "The judged sample: the only random one" },
  ],
};

export default spec;
