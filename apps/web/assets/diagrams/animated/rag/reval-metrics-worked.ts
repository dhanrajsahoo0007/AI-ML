import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import {
  RAG_TONE,
  RELEVANT_RANKS,
  RESULTS,
  TOP_K,
  ndcgAt,
  rankList,
  rankListWidth,
  recallAt,
  reciprocalRank,
} from "@/components/diagrams/presets/rag";

// Six ranking metrics worked by hand on one ranked list (page rag-retrieval-evaluation, "Core concepts").
// The list is RESULTS from presets/rag.ts: the ten nearest chunks for "How do I reset my password if I lost my
// phone?", relevant at ranks 2, 4 and 7 (3 relevant in all). Steps:
// 1 the list, relevant rows shaded, the k = 5 cut, a grade per row · 2 hit rate · 3 recall · 4 precision · 5 reciprocal
// rank · 6 average precision · 7 nDCG with binary and with graded gains.
//
// Working (computed below from RELEVANT_RANKS and the preset's recallAt, reciprocalRank and ndcgAt):
// - hit@5 = 1 (a relevant chunk in the top 5); hit@1 = 0 (rank 1 is the near miss "Change your password").
// - recall@5 = 2 / 3 = 0.67; recall@10 = 3 / 3 = 1.00.
// - precision@5 = 2 / 5 = 0.40.
// - reciprocal rank = 1 / 2 = 0.50 (MRR is its mean over questions).
// - AP = (P@2 + P@4 + P@7) / 3 = (1/2 + 2/4 + 3/7) / 3 = 1.43 / 3 = 0.48 (divided by all 3 relevant chunks).
// - nDCG@10, binary gain (the preset's ndcgAt): 1.39 / 2.13 = 0.65.
// - nDCG@10, graded gain rel / log2(rank + 1), grades GRADES below:
//   DCG = 1/1 + 2/log2(3) + 3/log2(5) + 2/log2(8) = 1 + 1.26 + 1.29 + 0.67 = 4.22;
//   ideal order 3, 2, 2, 1: 3/1 + 2/log2(3) + 2/log2(4) + 1/log2(5) = 3 + 1.26 + 1 + 0.43 = 5.69; 4.22 / 5.69 = 0.74.
// Local constant (illustrative, not in the preset): GRADES, one grade per row on the TREC Deep Learning track's
// four-point scale (3 perfectly relevant, 2 highly relevant, 1 related, 0 irrelevant; Craswell et al., 2020,
// arXiv:2003.07820, checked 2026-12-02). Grade ≥ 2 is exactly the preset's `relevant` flag (ranks 2, 4, 7); the near
// miss at rank 1 is "related" (1).
// The linear-gain form is the one ranx calls `ndcg` (https://amenra.github.io/ranx/metrics/, checked 2026-12-02).
//
// Geometry: rankList on the left (titles 220 wide, the grade in the score cell), six metric boxes on the right, one
// per step. Tones: titles blue, the k cut orange, metrics lime, grades neutral. One highlight: recall@5.

const GRADES: readonly number[] = [1, 2, 0, 3, 0, 0, 2, 0, 0, 0];

const f2 = (v: number) => v.toFixed(2);
const log2 = Math.log2;
const relevantCount = RELEVANT_RANKS.length; // 3
const inTop = RELEVANT_RANKS.filter((r) => r <= TOP_K).length; // 2
const first = Math.min(...RELEVANT_RANKS); // 2
const hit = (k: number) => (RELEVANT_RANKS.some((r) => r <= k) ? 1 : 0);
const precisionAt = (k: number) => RELEVANT_RANKS.filter((r) => r <= k).length / k;
const apTerms = RELEVANT_RANKS.map((r, i) => (i + 1) / r); // 1/2, 2/4, 3/7
const ap = apTerms.reduce((s, v) => s + v, 0) / relevantCount; // 0.48
const gradedDcg = GRADES.reduce((s, g, i) => s + g / log2(i + 2), 0); // 4.22
const idealGrades = [...GRADES].filter((g) => g > 0).sort((a, b) => b - a);
const gradedIdeal = idealGrades.reduce((s, g, i) => s + g / log2(i + 2), 0); // 5.69
const gain = (r: number) => 1 / log2(r + 1);
const binDcg = RELEVANT_RANKS.reduce((s, r) => s + gain(r), 0); // 1.39
const binIdeal = RELEVANT_RANKS.map((_, i) => gain(i + 1)).reduce((s, g) => s + g, 0); // 2.13

const LIST = { x: 20, y: 44, w: 220, rowH: 30, gap: 4 } as const;
const listRight = LIST.x + rankListWidth({ w: LIST.w, scoreW: 48 });
const BOX = { x: 420, w: 420, h: 46, gap: 10, y: 44 } as const;
const boxY = (i: number) => BOX.y + i * (BOX.h + BOX.gap);

const metric = (id: string, i: number, label: string, sub: string, highlight?: true): LayoutShape => ({
  id,
  type: "box",
  x: BOX.x,
  y: boxY(i),
  w: BOX.w,
  h: BOX.h,
  label,
  sub,
  tone: RAG_TONE.rank,
  fill: "pastel",
  highlight,
  step: i + 2,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Six ranking metrics from one ranked list",
  width: 860,
  height: 440,
  steps: [
    { title: "Ten results; relevant at ranks 2, 4 and 7; the prompt reads the top 5" },
    { title: `Hit rate@${TOP_K}: is any relevant chunk in the top ${TOP_K}?` },
    { title: `Recall@${TOP_K}: how many of the ${relevantCount} relevant chunks reached the prompt?` },
    { title: `Precision@${TOP_K}: how much of the top ${TOP_K} is relevant?` },
    { title: "Reciprocal rank: how early is the first relevant chunk?" },
    { title: "Average precision: precision at each relevant rank, averaged" },
    { title: "nDCG@10: credit that shrinks with rank, with binary or graded gains" },
  ],
  shapes: [
    {
      id: "list-title",
      type: "text",
      x: LIST.x,
      y: 16,
      w: listRight - LIST.x - 56,
      h: 20,
      label: "Results for the main question",
      tone: RAG_TONE.infra,
      step: 1,
    },
    {
      id: "grade-title",
      type: "text",
      x: listRight - 52,
      y: 16,
      w: 56,
      h: 20,
      label: "grade",
      tone: RAG_TONE.infra,
      step: 1,
    },
    ...rankList(
      "list",
      LIST.x,
      LIST.y,
      RESULTS.map((r, i) => ({ title: r.title, relevant: r.relevant, scoreLabel: String(GRADES[i]) })),
      {
        w: LIST.w,
        rowH: LIST.rowH,
        gap: LIST.gap,
        cut: TOP_K,
        cutLabel: `k = ${TOP_K}`,
        scoreTone: RAG_TONE.infra,
        step: 1,
      }
    ),
    {
      id: "legend",
      type: "text",
      x: LIST.x,
      y: LIST.y + 10 * (LIST.rowH + LIST.gap) + 6,
      w: 400,
      h: 20,
      label: "shaded = relevant (grade 2 or 3); grades illustrative",
      tone: RAG_TONE.infra,
      step: 1,
    },
    metric(
      "hit",
      0,
      `Hit@${TOP_K} = ${hit(TOP_K)}   (hit@1 = ${hit(1)})`,
      "1 if any relevant chunk is in the top k, else 0"
    ),
    metric(
      "recall",
      1,
      `Recall@${TOP_K} = ${inTop} / ${relevantCount} = ${f2(recallAt(TOP_K))}   (@10 = ${f2(recallAt(10))})`,
      "relevant chunks in the top k ÷ all relevant chunks",
      true
    ),
    metric(
      "precision",
      2,
      `Precision@${TOP_K} = ${inTop} / ${TOP_K} = ${f2(precisionAt(TOP_K))}`,
      "relevant chunks in the top k ÷ k"
    ),
    metric(
      "rr",
      3,
      `Reciprocal rank = 1 / ${first} = ${f2(reciprocalRank())}`,
      "MRR is this number averaged over the questions"
    ),
    metric(
      "ap",
      4,
      `AP = (1/2 + 2/4 + 3/7) / ${relevantCount} = ${f2(ap)}`,
      "precision at each relevant rank, ÷ all relevant; MAP = mean"
    ),
    metric(
      "ndcg",
      5,
      `nDCG@10 = ${f2(binDcg)} / ${f2(binIdeal)} = ${f2(ndcgAt(10))}   (graded: ${f2(gradedDcg / gradedIdeal)})`,
      `graded ${f2(gradedDcg)} / ${f2(gradedIdeal)}; gain ÷ log2(rank + 1) ÷ the best order`
    ),
  ],
};

export default spec;
