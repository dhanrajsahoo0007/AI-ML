import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, RESULTS, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST } from "@/components/diagrams/presets/rag-scale";

// Claim-level faithfulness on one help-centre answer (page rag-faithfulness-and-groundedness, "Core concepts"). The
// answer to QUESTIONS.main is the one rag-evaluation.mdx scores: four claims, three supported by the chunks in the
// prompt, and "support can text you a new code" supported by none. Faithfulness = 3 ÷ 4 = 0.75, the same number the
// hub page quotes. The answer wording and the claim split are ILLUSTRATIVE.
// Working:
// - The prompt holds the top TOP_K = 5 chunks of RESULTS (ranks 1 to 5); the relevant ones are ranks 2 and 4.
// - Claims 1 and 2 are backed by rank 2 ("Reset a forgotten password"), claim 3 by rank 4 ("Lost phone: use a backup
//   code"), claim 4 by nothing. Supported = 3, all = 4, 3 ÷ 4 = 0.75.
// - Checks at two sizes: the help centre's golden set, 200 answers (rag-evaluation, illustrative) × 4 claims = 800
//   claim checks a run; the archive's judged sample, SCALE_COST.judgedPerDay = 10,000 answers × 4 = 40,000 a day.
// Steps: 1 the answer and the chunks it was written from · 2 split into atomic claims · 3 each claim checked against
// the chunks · 4 the score, at two sizes.
// Geometry (860 wide): sentences x 20 (w 200); claims x 250 (w 230); verdict cells x 492 (w 92); chunk boxes x 620
// (w 226, in rank order, relevant ones pastel). Claim rows y 60 + 62 i (h 50); chunk rows y 60 + 48 i (h 40).
// Tones (RAG_TONE): answer and claims green, chunks blue, verdicts lime (a score), the unsupported verdict red.
// Facts: Ragas faithfulness = claims "supported by the retrieved context" ÷ all claims
// (docs.ragas.io, faithfulness page, checked 2026-12-02).

const GOLDEN = 200; // golden-set size used on rag-evaluation.mdx (illustrative)
const CLAIMS = [
  { text: "Choose 'Forgot password'\non the sign-in page", rank: 2 },
  { text: "A reset link goes\nto your email", rank: 2 },
  { text: "Without your phone, a\nbackup code signs you in", rank: 4 },
  { text: "Support can text\nyou a new code", rank: 0 },
] as const;
const supported = CLAIMS.filter((c) => c.rank > 0).length; // 3
const score = supported / CLAIMS.length; // 0.75

const claimY = (i: number) => 60 + i * 62;
const header = (id: string, x: number, w: number, label: string, step: number): LayoutShape => ({
  id,
  type: "text",
  x,
  y: 24,
  w,
  h: 22,
  label,
  tone: RAG_TONE.infra,
  step,
});

const shapes: LayoutShape[] = [
  header("h-answer", 20, 200, "The answer", 1),
  header("h-chunks", 620, 226, `Chunks in the prompt (top ${TOP_K})`, 1),
  header("h-claims", 250, 230, "Atomic claims", 2),
  header("h-verdict", 488, 100, "Verdict", 3),
  {
    id: "s0",
    type: "box",
    x: 20,
    y: claimY(0),
    w: 200,
    h: 112,
    label: "Choose 'Forgot password'\non the sign-in page; a\nreset link goes to your email.",
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 1,
  },
  {
    id: "s1",
    type: "box",
    x: 20,
    y: claimY(2),
    w: 200,
    h: 112,
    label: "Lost your phone? Use a\nbackup code, or support\ncan text you a new code.",
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 1,
  },
  ...RESULTS.slice(0, TOP_K).map((r, i): LayoutShape => ({
    id: `ch${i + 1}`,
    type: "box",
    x: 620,
    y: 60 + i * 48,
    w: 226,
    h: 40,
    label: r.title,
    tone: RAG_TONE.text,
    fill: r.relevant ? "pastel" : "paper",
    step: 1,
  })),
];

CLAIMS.forEach((c, i) => {
  const ok = c.rank > 0;
  shapes.push(
    {
      id: `c${i}`,
      type: "box",
      x: 250,
      y: claimY(i),
      w: 230,
      h: 50,
      label: c.text,
      tone: RAG_TONE.answer,
      step: 2,
    },
    { id: `split${i}`, type: "arrow", x: 0, y: 0, from: i < 2 ? "s0" : "s1", to: `c${i}`, step: 2 },
    {
      id: `v${i}`,
      type: "cell",
      x: 492,
      y: claimY(i) + 5,
      w: 92,
      h: 40,
      label: ok ? "supported" : "unsupported",
      tone: ok ? RAG_TONE.rank : RAG_TONE.failure,
      fill: "pastel",
      highlight: ok ? undefined : true,
      step: 3,
    }
  );
  if (ok) shapes.push({ id: `link${i}`, type: "arrow", x: 0, y: 0, from: `v${i}`, to: `ch${c.rank}`, step: 3 });
});

shapes.push(
  {
    id: "score",
    type: "box",
    x: 250,
    y: 322,
    w: 334,
    h: 52,
    label: `Faithfulness = ${supported} ÷ ${CLAIMS.length} = ${score.toFixed(2)}`,
    sub: "claims the chunks support ÷ all claims",
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 4,
  },
  {
    id: "sizes",
    type: "text",
    x: 20,
    y: 388,
    w: 826,
    h: 40,
    label: `Help centre: ${GOLDEN} golden answers × ${CLAIMS.length} claims = ${fmt(GOLDEN * CLAIMS.length)} checks a run.\nArchive: ${fmt(SCALE_COST.judgedPerDay)} sampled answers × ${CLAIMS.length} = ${fmt(SCALE_COST.judgedPerDay * CLAIMS.length)} checks a day.`,
    tone: RAG_TONE.infra,
    step: 4,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "Faithfulness, claim by claim",
  width: 860,
  height: 440,
  steps: [
    { title: "The answer, and the five chunks it was written from" },
    { title: `Split into ${CLAIMS.length} atomic claims, one fact each` },
    { title: `Each claim checked against the chunks: ${supported} supported, 1 not` },
    { title: `Faithfulness = ${supported} ÷ ${CLAIMS.length} = ${score.toFixed(2)}` },
  ],
  shapes,
};

export default spec;
