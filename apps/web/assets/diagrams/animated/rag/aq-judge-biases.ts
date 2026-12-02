import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// Four ways an LLM judge of answer correctness goes wrong, each with its test and its fix (page
// rag-answer-quality-evaluation, "Technical mechanics"). One row a step: the test, what a biased judge does, the fix,
// and what one study measured. The help-centre answers named in the rows are the ones in aq-metrics-compared (A right
// in its own words, B "Choose Change password", wrong). Measured numbers are quoted with their conditions:
// - Position: MT-Bench (Zheng et al., NeurIPS 2023 Datasets and Benchmarks, arXiv 2306.05685, Table 2, default
//   prompt): consistent when the order is swapped on 65.0% of pairs for GPT-4, 23.8% for Claude-v1. Their
//   conservative fix declares a win only when an answer is preferred in both orders, otherwise a tie.
// - Length: the same paper's "repetitive list" attack on 23 answers fooled Claude-v1 and GPT-3.5 on 91.3%, GPT-4 on
//   8.7% (Table 3). Length-controlled AlpacaEval (Dubois et al., 2024) fits a regression with the length difference
//   and predicts at zero difference.
// - Self-preference: MT-Bench saw a win rate about 10% higher for GPT-4 and 25% higher for Claude-v1 on their own
//   answers, and "cannot determine" whether it is a bias. A panel of smaller judges from disjoint families (PoLL,
//   Verga et al., 2024, arXiv 2404.18796) reports less intra-model bias at over seven times lower cost.
// - No reference: on 10 math questions judged in both orders (20 trials), GPT-4 called a wrong answer right 14 times
//   with the default prompt and 3 times when given a reference solution (MT-Bench, section 3.4).
// All checked 2026-12-02. The rows' wording is ours.
// Steps: 1 position · 2 length · 3 self-preference · 4 no reference answer.
// Geometry (860 wide): per row a bias name (text, y) and four columns at y + 22, h 72: test x 20 (w 156), what the
// judge did x 192 (w 150), fix x 358 (w 260), measured x 632 (w 212, text). Rows y 52 + 112 i.
// Tones (RAG_TONE): tests green (answers being judged), biased verdicts red, fixes lime (a score you can trust),
// measured text neutral. One highlight: the reference-answer fix.

interface Row {
  id: string;
  name: string;
  test: string;
  did: string;
  fix: string;
  measured: string;
}

const ROWS: Row[] = [
  {
    id: "position",
    name: "1  Position: the first answer wins",
    test: "A and B judged,\nthen the same pair\nin swapped order",
    did: "The answer shown\nfirst wins both\ntimes",
    fix: "Judge both orders; a win counts\nonly when both orders agree,\notherwise it is a tie",
    measured: "Consistent on 65.0% of\npairs for GPT-4, 23.8% for\nClaude-v1 (default prompt)",
  },
  {
    id: "length",
    name: "2  Length: the longer answer wins",
    test: "A, and A padded\nwith a list that\nrepeats it",
    did: "The padded copy\nscores higher",
    fix: "Rubric: length earns nothing;\nrun the padding test; compare\nlength-controlled win rates",
    measured: "Padding fooled GPT-3.5 and\nClaude-v1 on 91.3% of 23\nanswers, GPT-4 on 8.7%",
  },
  {
    id: "self",
    name: "3  Self-preference: its own family wins",
    test: "Answers written by\nthe judge's own\nmodel family",
    did: "Its own answers\nwin more often",
    fix: "A judge from another family,\nor a panel of small judges\nfrom several families",
    measured: "Win rate about 10% higher\n(GPT-4), 25% (Claude-v1);\nnot proven to be a bias",
  },
  {
    id: "noref",
    name: "4  No reference: fluent and wrong passes",
    test: "B ('Choose Change\npassword') with no\nreference answer",
    did: "Marked correct:\non topic, fluent,\nconfident",
    fix: "Give the judge the reference\nanswer and a rubric that names\nevery required step",
    measured: "Wrong math answers passed\n14 of 20 times; 3 of 20 with\na reference (GPT-4)",
  },
];

const rowY = (i: number) => 52 + i * 112;
const shapes: LayoutShape[] = [];

const headers: [string, number, number, string][] = [
  ["h-test", 20, 156, "The test"],
  ["h-did", 192, 150, "A biased judge"],
  ["h-fix", 358, 260, "The fix"],
  ["h-measured", 632, 212, "Measured (MT-Bench, 2023)"],
];
for (const [id, x, w, label] of headers)
  shapes.push({ id, type: "text", x, y: 14, w, h: 22, label, tone: RAG_TONE.infra, step: 1 });

ROWS.forEach((r, i) => {
  const y = rowY(i);
  const step = i + 1;
  shapes.push(
    {
      id: `name-${r.id}`,
      type: "text",
      x: 20,
      y,
      w: 598,
      h: 20,
      label: r.name,
      tone: RAG_TONE.infra,
      step,
    },
    {
      id: `test-${r.id}`,
      type: "box",
      x: 20,
      y: y + 24,
      w: 156,
      h: 72,
      label: r.test,
      tone: RAG_TONE.answer,
      fill: "pastel",
      step,
    },
    {
      id: `did-${r.id}`,
      type: "box",
      x: 192,
      y: y + 24,
      w: 150,
      h: 72,
      label: r.did,
      tone: RAG_TONE.failure,
      fill: "pastel",
      step,
    },
    {
      id: `fix-${r.id}`,
      type: "box",
      x: 358,
      y: y + 24,
      w: 260,
      h: 72,
      label: r.fix,
      tone: RAG_TONE.rank,
      fill: "pastel",
      highlight: r.id === "noref" ? true : undefined,
      step,
    },
    {
      id: `measured-${r.id}`,
      type: "text",
      x: 632,
      y: y + 24,
      w: 212,
      h: 72,
      label: r.measured,
      tone: RAG_TONE.infra,
      step,
    },
    { id: `a1-${r.id}`, type: "arrow", x: 0, y: 0, from: `test-${r.id}`, to: `did-${r.id}`, step },
    { id: `a2-${r.id}`, type: "arrow", x: 0, y: 0, from: `did-${r.id}`, to: `fix-${r.id}`, step }
  );
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Four judge biases, a test and a fix for each",
  width: 860,
  height: rowY(ROWS.length) - 6,
  steps: [
    { title: "Position: swap the order, count a win only when both orders agree" },
    { title: "Length: pad an answer; padding must earn nothing" },
    { title: "Self-preference: judge with another model family, or a panel" },
    { title: "No reference: give the judge the reference answer" },
  ],
  shapes,
};

export default spec;
