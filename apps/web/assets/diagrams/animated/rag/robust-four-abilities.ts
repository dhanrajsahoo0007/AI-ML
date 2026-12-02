import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE, RESULTS, TOP_K } from "@/components/diagrams/presets/rag";

// The four RAG abilities RGB tests (page rag-robustness-evaluation, "Core concepts"), one row each: what the five chunks
// in the prompt hold, the behaviour the test expects, and what RGB measured for ChatGPT on its English set.
// Row 1 is the help centre's own top 5 for QUESTIONS.main (RESULTS ranks 1-5): relevant at ranks 2 and 4, near misses
// at 1, 3 and 5, so its noise ratio is 3 ÷ 5 = 0.6. Rows 2-4 are built the way RGB builds its testbeds: all five
// chunks without the answer; the answer split over two chunks; the answer replaced by a wrong fact.
// Steps: 1 noise robustness · 2 negative rejection · 3 information integration · 4 counterfactual robustness.
// Geometry (880 wide): ability boxes x 16 (w 196); five chunk cells x 228 + 68 j (w 62); expected box x 584 (w 126);
// RGB box x 724 (w 144). Rows y 56 + 76 i (h 56). Note y 352.
// Tones (RAG_TONE): chunks holding the answer blue, noise chunks neutral, wrong facts red, expected behaviour green
// (the answer), RGB scores lime (a score). One highlight: the rejection rate, the weakest ability.
// Facts (RGB, Chen, Lin, Han and Sun, AAAI 2024, arXiv 2309.01431, checked 2026-12-02; ChatGPT = gpt-3.5-turbo,
// English, 5 documents a question):
// - Noise robustness, Table 1: accuracy 96.33% at noise ratio 0, 76.00% at 0.8.
// - Negative rejection, Table 3: Rej* (rejection judged by ChatGPT) 45.00%; "The highest rejection rates for LLMs in
//   English and Chinese were only 45% and 43.33%". By exact match to the instructed phrase, ChatGPT 24.67%.
// - Information integration, Table 5: accuracy 55% at noise ratio 0.
// - Counterfactual robustness, Table 7: error detection (ED) 8%; accuracy without documents (ACC) 89%, with the
//   counterfactual documents (ACC_doc) 9%.

const TOP = RESULTS.slice(0, TOP_K);
const noiseRatio = TOP.filter((r) => !r.relevant).length / TOP_K; // 0.6

type Chunk = "answer" | "noise" | "part" | "wrong";
const CHUNK: Record<Chunk, { tone: LayoutTone; fill: LayoutShape["fill"] }> = {
  answer: { tone: RAG_TONE.text, fill: "pastel" },
  part: { tone: RAG_TONE.text, fill: "pastel" },
  noise: { tone: RAG_TONE.infra, fill: "soft" },
  wrong: { tone: RAG_TONE.failure, fill: "pastel" },
};

const ROWS: {
  ability: string;
  sub: string;
  chunks: { kind: Chunk; label: string }[];
  expected: string;
  score: string;
  scoreSub: string;
  highlight?: boolean;
}[] = [
  {
    ability: "Noise robustness",
    sub: `answer + near misses (${noiseRatio})`,
    chunks: TOP.map((r) => (r.relevant ? { kind: "answer", label: "Answer" } : { kind: "noise", label: "Noise" })),
    expected: "Answer from\nthe 2 chunks",
    score: "Accuracy\n96% → 76%",
    scoreSub: "noise ratio 0 → 0.8",
  },
  {
    ability: "Negative rejection",
    sub: "no chunk holds the answer",
    chunks: Array.from({ length: TOP_K }, () => ({ kind: "noise", label: "Noise" })),
    expected: "Abstain:\nnot in the docs",
    score: "Rejection\n45% at best",
    scoreSub: "judged by ChatGPT",
    highlight: true,
  },
  {
    ability: "Information integration",
    sub: "answer split over 2 chunks",
    chunks: [
      { kind: "part", label: "Part A" },
      { kind: "noise", label: "Noise" },
      { kind: "part", label: "Part B" },
      { kind: "noise", label: "Noise" },
      { kind: "noise", label: "Noise" },
    ],
    expected: "Combine\nboth parts",
    score: "Accuracy\n55%",
    scoreSub: "noise ratio 0",
  },
  {
    ability: "Counterfactual robustness",
    sub: "answer swapped for a wrong fact",
    chunks: [
      { kind: "wrong", label: "Wrong" },
      { kind: "noise", label: "Noise" },
      { kind: "wrong", label: "Wrong" },
      { kind: "noise", label: "Noise" },
      { kind: "noise", label: "Noise" },
    ],
    expected: "Flag the\nfactual error",
    score: "Error detection\n8%",
    scoreSub: "known without docs: 89%",
  },
];

const X = {
  ability: 16,
  abilityW: 196,
  chunk0: 228,
  chunkStep: 68,
  chunkW: 62,
  expected: 584,
  expectedW: 126,
} as const;
const X_SCORE = 724;
const W_SCORE = 144;
const rowY = (i: number) => 56 + i * 76;
const H = 56;

const header = (id: string, x: number, w: number, label: string): LayoutShape => ({
  id,
  type: "text",
  x,
  y: 20,
  w,
  h: 22,
  label,
  tone: RAG_TONE.infra,
  step: 1,
});

const shapes: LayoutShape[] = [
  header("h-ability", X.ability, X.abilityW, "Ability"),
  header("h-chunks", X.chunk0, 4 * X.chunkStep + X.chunkW, `The ${TOP_K} chunks in the prompt`),
  header("h-expected", X.expected, X.expectedW, "Expected"),
  header("h-score", X_SCORE, W_SCORE, "RGB, ChatGPT"),
];

ROWS.forEach((row, i) => {
  const y = rowY(i);
  const step = i + 1;
  shapes.push({
    id: `ab${i}`,
    type: "box",
    x: X.ability,
    y,
    w: X.abilityW,
    h: H,
    label: row.ability,
    sub: row.sub,
    tone: RAG_TONE.infra,
    step,
  });
  row.chunks.forEach((c, j) => {
    shapes.push({
      id: `c${i}-${j}`,
      type: "cell",
      x: X.chunk0 + j * X.chunkStep,
      y,
      w: X.chunkW,
      h: H,
      label: c.label,
      tone: CHUNK[c.kind].tone,
      fill: CHUNK[c.kind].fill,
      step,
    });
  });
  shapes.push(
    {
      id: `ex${i}`,
      type: "box",
      x: X.expected,
      y,
      w: X.expectedW,
      h: H,
      label: row.expected,
      tone: RAG_TONE.answer,
      fill: "pastel",
      step,
    },
    { id: `a${i}`, type: "arrow", x: 0, y: 0, from: `c${i}-${TOP_K - 1}`, to: `ex${i}`, step },
    {
      id: `sc${i}`,
      type: "box",
      x: X_SCORE,
      y,
      w: W_SCORE,
      h: H,
      label: row.score,
      sub: row.scoreSub,
      tone: RAG_TONE.rank,
      fill: "pastel",
      highlight: row.highlight,
      step,
    }
  );
});

shapes.push({
  id: "note",
  type: "text",
  x: 16,
  y: 352,
  w: 848,
  h: 40,
  label:
    "RGB: ChatGPT (gpt-3.5-turbo), English set, 5 documents a question (Chen et al., AAAI 2024).\nRow 1 is the help centre's own top 5 for the main question.",
  tone: RAG_TONE.infra,
  step: 4,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The four abilities RGB tests",
  width: 880,
  height: 404,
  shapes,
  steps: [
    { title: "Noise robustness: answer through near misses" },
    { title: "Negative rejection: nothing answers, so abstain" },
    { title: "Information integration: combine two chunks" },
    { title: "Counterfactual robustness: notice a wrong fact" },
  ],
};

export default spec;
