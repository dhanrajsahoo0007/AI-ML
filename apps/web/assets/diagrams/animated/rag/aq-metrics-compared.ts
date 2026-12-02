import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// One reference answer, three candidate answers and each metric's verdict (page rag-answer-quality-evaluation, "Core
// concepts"). The question is QUESTIONS.main ("How do I reset my password if I lost my phone?"). The reference and the
// three candidates are ILLUSTRATIVE wording:
// - A is right in its own words; B copies the reference and changes two words ("Change" for "Forgot", "text" for
//   "backup"), which makes it wrong for someone without a phone; C is right but answers one of the three parts.
// Exact match, token F1 and ROUGE-L are computed below from the texts:
// - Exact match and token F1 follow the SQuAD v2.0 evaluation script (rajpurkar.github.io/SQuAD-explorer, checked
//   2026-12-02): lower case, strip punctuation, drop "a", "an", "the", split on spaces; F1 over the shared bag of
//   tokens. Reference 23 tokens. A shares 9 of 24: P 0.375, R 0.391, F1 0.38. B shares 21 of 23: F1 0.91. C shares 10
//   of 10: P 1.0, R 0.435, F1 0.61.
// - ROUGE-L: longest common subsequence F-measure with beta = 1, as the rouge-score package reports it (Lin 2004
//   defines R = LCS / reference length, P = LCS / candidate length). Tokens: lower case, non-alphanumerics to spaces,
//   so "sign-in" is two tokens and articles stay: reference 27 tokens. A: LCS 12 of 27 and 27, F 0.44. B: 25, F 0.93.
//   C: 13 of 13 and 27, F 0.65.
// BERTScore and cosine are MEASURED (2026-12-02) with BAAI bge-small-en-v1.5 (the cached open model, weights read
// directly): cosine of the normalised [CLS] vectors (the model's pooling), and the BERTScore F1 formula (greedy
// matching of token vectors, no idf, no baseline rescaling) on the same model's last layer. The BERTScore library's
// own default for English is roberta-large, so these BERTScore values are this model's, not the library default's.
// For scale on the same model: an unrelated help-centre sentence ("Delete your account from the settings page; this
// cannot be undone.") scores cosine 0.63 and BERTScore F1 0.55 against the reference.
// The judge column is an ILLUSTRATIVE verdict of a rubric judge that reads the reference (right / wrong / incomplete).
// Steps: 1 the reference and three candidates · 2 exact match and token F1 · 3 ROUGE-L · 4 BERTScore and cosine ·
// 5 a judge with the reference.
// Geometry (870 wide): answer boxes x 20 (w 380, h 70) in rows y 140 + 84 i; reference box y 50; metric cells
// x 414 + 74 j (w 70, h 50, centred on the row); headers y 92 (h 36).
// Tones (RAG_TONE): candidates green (answers), reference neutral, scores lime, the wrong answer's verdict red.

const REFERENCE =
  "Choose Forgot password on the sign-in page and open the emailed link. Without your phone, use a backup code. With no backup codes, verify your ID.";

interface Candidate {
  id: string;
  name: string;
  lines: string;
  text: string;
  /** Measured with bge-small-en-v1.5 (see header). */
  bertscore: number;
  cosine: number;
  verdict: string;
  ok: boolean;
}

const CANDIDATES: Candidate[] = [
  {
    id: "a",
    name: "A: right, in its own words",
    lines:
      "Tap Forgot password at sign-in and follow the link\nwe email you. Phone gone? Enter a saved backup\ncode; if you have none, confirm your identity.",
    text: "Tap Forgot password at sign-in and follow the link we email you. Phone gone? Enter a saved backup code; if you have none, confirm your identity.",
    bertscore: 0.853,
    cosine: 0.884,
    verdict: "right",
    ok: true,
  },
  {
    id: "b",
    name: "B: two words changed, wrong",
    lines:
      "Choose Change password on the sign-in page and\nopen the emailed link. Without your phone, use a\ntext code. With no backup codes, verify your ID.",
    text: "Choose Change password on the sign-in page and open the emailed link. Without your phone, use a text code. With no backup codes, verify your ID.",
    bertscore: 0.957,
    cosine: 0.964,
    verdict: "wrong",
    ok: false,
  },
  {
    id: "c",
    name: "C: right, one part of three",
    lines: "Choose Forgot password on the sign-in page\nand open the emailed link.",
    text: "Choose Forgot password on the sign-in page and open the emailed link.",
    bertscore: 0.768,
    cosine: 0.806,
    verdict: "incomplete",
    ok: false,
  },
];

// ── The lexical metrics, computed ──────────────────────────────────────────────────────────────────────────────────

const PUNCT = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g;
const squadTokens = (s: string) =>
  s
    .toLowerCase()
    .replace(PUNCT, "")
    .replace(/\b(a|an|the)\b/g, " ")
    .split(/\s+/)
    .filter(Boolean);
const rougeTokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);

const exactMatch = (c: string, r: string) => (squadTokens(c).join(" ") === squadTokens(r).join(" ") ? 1 : 0);

function tokenF1(c: string, r: string) {
  const ct = squadTokens(c);
  const counts = new Map<string, number>();
  for (const t of squadTokens(r)) counts.set(t, (counts.get(t) ?? 0) + 1);
  let shared = 0;
  for (const t of ct) {
    const n = counts.get(t) ?? 0;
    if (n > 0) {
      shared += 1;
      counts.set(t, n - 1);
    }
  }
  if (!shared) return 0;
  const p = shared / ct.length;
  const rc = shared / squadTokens(r).length;
  return (2 * p * rc) / (p + rc);
}

function rougeL(c: string, r: string) {
  const a = rougeTokens(r);
  const b = rougeTokens(c);
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      dp[i + 1][j + 1] = a[i] === b[j] ? dp[i][j] + 1 : Math.max(dp[i][j + 1], dp[i + 1][j]);
  const lcs = dp[a.length][b.length];
  if (!lcs) return 0;
  const p = lcs / b.length;
  const rc = lcs / a.length;
  return (2 * p * rc) / (p + rc);
}

const f2 = (x: number) => x.toFixed(2);

// ── Drawing ────────────────────────────────────────────────────────────────────────────────────────────────────

const rowY = (i: number) => 140 + i * 84;
const colX = (j: number) => 414 + j * 74;

const COLUMNS = [
  { head: "Exact\nmatch", step: 2, value: (c: Candidate) => String(exactMatch(c.text, REFERENCE)) },
  { head: "Token\nF1", step: 2, value: (c: Candidate) => f2(tokenF1(c.text, REFERENCE)) },
  { head: "ROUGE-L", step: 3, value: (c: Candidate) => f2(rougeL(c.text, REFERENCE)) },
  { head: "BERT-\nScore F1", step: 4, value: (c: Candidate) => f2(c.bertscore) },
  { head: "Cosine", step: 4, value: (c: Candidate) => f2(c.cosine) },
] as const;

const shapes: LayoutShape[] = [
  { id: "h-ref", type: "text", x: 20, y: 22, w: 380, h: 22, label: "Reference answer", tone: RAG_TONE.infra, step: 1 },
  {
    id: "ref",
    type: "box",
    x: 20,
    y: 50,
    w: 380,
    h: 70,
    label:
      "Choose Forgot password on the sign-in page and\nopen the emailed link. Without your phone, use a\nbackup code. With no backup codes, verify your ID.",
    tone: RAG_TONE.infra,
    fill: "soft",
    step: 1,
  },
  {
    id: "q",
    type: "text",
    x: 414,
    y: 50,
    w: 436,
    h: 40,
    label: "How do I reset my password\nif I lost my phone?",
    tone: RAG_TONE.query,
    step: 1,
  },
];

CANDIDATES.forEach((c, i) => {
  shapes.push(
    {
      id: `name-${c.id}`,
      type: "text",
      x: 20,
      y: rowY(i) - 2,
      w: 380,
      h: 18,
      label: c.name,
      tone: RAG_TONE.infra,
      step: 1,
    },
    {
      id: `ans-${c.id}`,
      type: "box",
      x: 20,
      y: rowY(i) + 18,
      w: 380,
      h: 60,
      label: c.lines,
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 1,
    }
  );
  COLUMNS.forEach((col, j) => {
    shapes.push({
      id: `m${j}-${c.id}`,
      type: "cell",
      x: colX(j),
      y: rowY(i) + 23,
      w: 70,
      h: 50,
      label: col.value(c),
      tone: RAG_TONE.rank,
      fill: "soft",
      quiet: true,
      step: col.step,
    });
  });
  shapes.push({
    id: `judge-${c.id}`,
    type: "cell",
    x: colX(COLUMNS.length),
    y: rowY(i) + 23,
    w: 70 + 6,
    h: 50,
    label: c.verdict,
    tone: c.ok ? RAG_TONE.rank : RAG_TONE.failure,
    fill: "pastel",
    highlight: c.id === "b" ? true : undefined,
    step: 5,
  });
});

COLUMNS.forEach((col, j) => {
  shapes.push({
    id: `h${j}`,
    type: "text",
    x: colX(j),
    y: 96,
    w: 70,
    h: 36,
    label: col.head,
    tone: RAG_TONE.infra,
    step: col.step,
  });
});
shapes.push(
  {
    id: "h-judge",
    type: "text",
    x: colX(COLUMNS.length),
    y: 96,
    w: 76,
    h: 36,
    label: "Judge +\nreference",
    tone: RAG_TONE.infra,
    step: 5,
  },
  {
    id: "note-lexical",
    type: "text",
    x: 20,
    y: rowY(3) + 4,
    w: 830,
    h: 20,
    label: "Every overlap and similarity score puts B, the wrong answer, first.",
    tone: RAG_TONE.infra,
    step: 4,
  },
  {
    id: "note-judge",
    type: "text",
    x: 20,
    y: rowY(3) + 38,
    w: 830,
    h: 20,
    label: "Only a judge that reads the reference finds the two words that matter.",
    tone: RAG_TONE.infra,
    step: 5,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "One reference, three answers, six verdicts",
  width: 870,
  height: rowY(3) + 70,
  steps: [
    { title: "A reference answer and three candidates: right, wrong, incomplete" },
    { title: "Exact match is 0 for all three; token F1 ranks the wrong answer first" },
    { title: "ROUGE-L, built on the longest shared word sequence, agrees" },
    { title: "BERTScore and cosine lift A above C, and still put B first" },
    { title: "A judge with the reference: A right, B wrong, C incomplete" },
  ],
  shapes,
};

export default spec;
