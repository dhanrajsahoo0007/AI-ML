import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, RESULTS, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST } from "@/components/diagrams/presets/rag-scale";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";

// Completeness scored part by part (page rag-answer-quality-evaluation, "Technical mechanics"). A three-part version
// of the main question; each part maps to one of the three relevant chunks in RESULTS (ranks 2, 4 and 7). The answer
// was written from the top TOP_K = 5, so the third part's chunk (rank 7, "No backup codes: verify your ID") never
// reached the prompt and the answer only half-covers it. The answer wording and the verdicts are ILLUSTRATIVE.
// Scoring follows the TREC 2024 RAG Track's nugget evaluation (Pradeep et al., 2024, arXiv 2411.09607, checked
// 2026-12-02): each nugget is support (1), partial_support (0.5) or not_support (0); the strict variant counts only
// full support. Here every part is a vital nugget.
// Working:
// - Completeness = (1 + 1 + 0.5) ÷ 3 = 0.83. Strict = 2 ÷ 3 = 0.67 (equal to recall@5 = 2 ÷ 3 on the same list, since
//   each part needs one chunk).
// - Help centre: 200 golden answers (rag-evaluation, illustrative) × 3 parts = 600 part verdicts a run, few enough
//   for a person to read.
// - Archive: SCALE_COST.judgedPerDay = 10,000 judged answers a day. Asking the judge for one verdict a part in the same
//   call adds about PART_TOKENS = 100 output tokens (ILLUSTRATIVE, local): 10,000 × 100 × PRICES.mid.output (10.00 USD
//   a million) = 10 USD a day, on top of SCALE_COST.judgePerDay (65 USD).
// Steps: 1 the question and the answer · 2 split into three parts and what each needs · 3 a verdict per part ·
// 4 the scores, and the cost at two sizes.
// Geometry (860 wide): question box y 20 (w 820); headers y 84; rows y 110 + 66 i (h 56): part x 20 (w 180), needs
// x 214 (w 180), answer x 408 (w 240), verdict x 662 (w 178); score boxes y 326 (w 400 each).
// Tones (RAG_TONE): question parts orange, the answer green, verdicts lime, the partial verdict red, needs neutral.

const PART_TOKENS = 100; // illustrative: extra judge output tokens for one verdict a part
const partCostPerDay = (SCALE_COST.judgedPerDay * PART_TOKENS * PRICES.mid.output) / 1e6; // 10

interface Part {
  part: string;
  needs: string;
  says: string;
  score: 0 | 0.5 | 1;
  rank: number;
}

const PARTS: Part[] = [
  {
    part: "1  How do I reset\nmy password?",
    needs: "Forgot password, then\nthe emailed link",
    says: "Choose Forgot password and\nopen the emailed link.",
    score: 1,
    rank: 2,
  },
  {
    part: "2  What if I lost\nmy phone?",
    needs: "Sign in with\na backup code",
    says: "Without your phone, enter\none of your backup codes.",
    score: 1,
    rank: 4,
  },
  {
    part: "3  What if I have\nno backup codes?",
    needs: "Verify your ID",
    says: "If you have none,\ncontact support.",
    score: 0.5,
    rank: 7,
  },
];

const full = PARTS.filter((p) => p.score === 1).length; // 2
const completeness = PARTS.reduce((s, p) => s + p.score, 0) / PARTS.length; // 0.83
const strict = full / PARTS.length; // 0.67
const missed = RESULTS[PARTS[2].rank - 1].title; // "No backup codes: verify your ID"

const rowY = (i: number) => 110 + i * 66;

const shapes: LayoutShape[] = [
  {
    id: "question",
    type: "box",
    x: 20,
    y: 20,
    w: 820,
    h: 44,
    label: "How do I reset my password, what if I lost my phone, and what if I have no backup codes?",
    tone: RAG_TONE.query,
    fill: "pastel",
    step: 1,
  },
  {
    id: "h-part",
    type: "text",
    x: 20,
    y: 84,
    w: 180,
    h: 20,
    label: "Part of the question",
    tone: RAG_TONE.infra,
    step: 2,
  },
  {
    id: "h-needs",
    type: "text",
    x: 214,
    y: 84,
    w: 180,
    h: 20,
    label: "A full answer needs",
    tone: RAG_TONE.infra,
    step: 2,
  },
  { id: "h-says", type: "text", x: 408, y: 84, w: 240, h: 20, label: "The answer says", tone: RAG_TONE.infra, step: 1 },
  { id: "h-verdict", type: "text", x: 662, y: 84, w: 178, h: 20, label: "Verdict", tone: RAG_TONE.infra, step: 3 },
];

PARTS.forEach((p, i) => {
  const y = rowY(i);
  const ok = p.score === 1;
  shapes.push(
    {
      id: `part${i}`,
      type: "box",
      x: 20,
      y,
      w: 180,
      h: 56,
      label: p.part,
      tone: RAG_TONE.query,
      fill: "soft",
      step: 2,
    },
    {
      id: `needs${i}`,
      type: "box",
      x: 214,
      y,
      w: 180,
      h: 56,
      label: p.needs,
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 2,
    },
    {
      id: `says${i}`,
      type: "box",
      x: 408,
      y,
      w: 240,
      h: 56,
      label: p.says,
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 1,
    },
    {
      id: `verdict${i}`,
      type: "cell",
      x: 662,
      y,
      w: 178,
      h: 56,
      label: ok ? "supported: 1" : "partial: 0.5",
      sub: ok ? `chunk at rank ${p.rank}` : `rank ${p.rank}, not in the top ${TOP_K}`,
      tone: ok ? RAG_TONE.rank : RAG_TONE.failure,
      fill: "pastel",
      highlight: ok ? undefined : true,
      step: 3,
    }
  );
});

const SCORE_Y = rowY(PARTS.length) + 18;
shapes.push(
  {
    id: "score",
    type: "box",
    x: 20,
    y: SCORE_Y,
    w: 400,
    h: 52,
    label: `Completeness = (1 + 1 + 0.5) ÷ ${PARTS.length} = ${completeness.toFixed(2)}`,
    sub: "support 1, partial 0.5, missing 0",
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 4,
  },
  {
    id: "strict",
    type: "box",
    x: 440,
    y: SCORE_Y,
    w: 400,
    h: 52,
    label: `Strict completeness = ${full} ÷ ${PARTS.length} = ${strict.toFixed(2)}`,
    sub: "only full support counts",
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 4,
  },
  {
    id: "why",
    type: "text",
    x: 20,
    y: SCORE_Y + 62,
    w: 820,
    h: 20,
    label: `Part 3 needed "${missed}", rank ${PARTS[2].rank}: retrieval lost it before the model wrote a word.`,
    tone: RAG_TONE.infra,
    step: 4,
  },
  {
    id: "sizes",
    type: "text",
    x: 20,
    y: SCORE_Y + 88,
    w: 820,
    h: 40,
    label: `Help centre: 200 golden answers × ${PARTS.length} parts = ${fmt(200 * PARTS.length)} verdicts a run, read by a person.\nArchive: ${fmt(SCALE_COST.judgedPerDay)} judged answers a day × ${PART_TOKENS} more output tokens = ${fmt(Math.round(partCostPerDay))} USD a day for per-part verdicts.`,
    tone: RAG_TONE.infra,
    step: 4,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "Completeness, part by part",
  width: 860,
  height: SCORE_Y + 140,
  steps: [
    { title: "A three-part question and the answer it got" },
    { title: "Split the question into parts, each with what a full answer needs" },
    { title: "A verdict per part: two supported, one partial" },
    { title: `Completeness ${completeness.toFixed(2)}, strict ${strict.toFixed(2)}` },
  ],
  shapes,
};

export default spec;
