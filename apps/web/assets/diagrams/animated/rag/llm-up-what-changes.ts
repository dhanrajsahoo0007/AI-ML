import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";
import { PROMPT, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Six ways the archive's answers change when the answer model changes, even when the candidate scores better (page
// rag-scenario-llm-upgrade, "Core concepts"). One row per change: what the current model does, what the candidate
// does, and the check that catches it. Steps: 1 shape (citation markers, request fields) · 2 behaviour (abstentions,
// grounding) · 3 size (answer length, tokenizer).
//
// Numbers:
// - Cost per searched question SCALE_COST.searched 0.00846 USD; the cost limit is 10% over it, 0.0093 USD (the
//   three-column gate on rag-evaluation).
// - Length: ANSWER_TOKENS_CANDIDATE 450 (ILLUSTRATIVE) against SCALE_COST.answerTokens 300: 150 more output tokens ×
//   PRICES.mid.output 10.00 USD a million = 0.0015 USD → 0.00996 USD a searched question, over the limit.
// - Tokenizer: TOKEN_RATIO = 750 ÷ 555 = 1.35 (rounded to two places before use). Anthropic's models overview (checked 2026-12-02) says 1M tokens is
//   "roughly 555k words" on the tokenizer introduced with Claude Opus 4.7 and about 750k words on earlier models; the
//   ratio is our arithmetic from those two rough figures. PROMPT.total 2,215 × 1.35 = 2,990 tokens;
//   SCALE_TRAFFIC.promptTokensPeakPerSecond 89,728 × 1.35 = 121,133 a second.
// - Request fields: Anthropic's deprecations page (checked 2026-12-02): temperature, top_p and top_k return a 400 on
//   Claude 4.7 and later when set to a non-default value (earlier API versions), and are removed in API version
//   2026-10-21.
// - Faithfulness 0.91 baseline and the 0.90 limit, and the 'codes are 8 digits' claim, are the evaluation pages'.
// The citation markers and the abstention example are illustrative.
//
// Geometry (880 wide): header text at y 14; rows y 44 + 62 i, boxes 46 tall; columns name x 20 (w 140), current
// x 172 (w 215), candidate x 399 (w 215), caught by x 626 (w 234). Tones (three plus neutral): current answers green,
// the candidate's break red, checks lime, names neutral. No highlight.

const ANSWER_TOKENS_CANDIDATE = 450;
const TOKEN_RATIO = Math.round((750 / 555) * 100) / 100; // 1.35
const COST_LIMIT = SCALE_COST.searched * 1.1;

const longerAnswerUsd =
  SCALE_COST.searched + ((ANSWER_TOKENS_CANDIDATE - SCALE_COST.answerTokens) * PRICES.mid.output) / 1e6; // 0.00996
const candidatePrompt = PROMPT.total * TOKEN_RATIO; // 2,990
const candidatePeak = SCALE_TRAFFIC.promptTokensPeakPerSecond * TOKEN_RATIO; // 121,133

interface Row {
  id: string;
  name: string;
  current: [string, string];
  candidate: [string, string];
  caught: [string, string];
  step: number;
}

const ROWS: Row[] = [
  {
    id: "cite",
    name: "Citation markers",
    current: ["…a backup code [2][4]", "the parser finds 2 citations"],
    candidate: ["…a backup code (Source 2)", "the parser finds none"],
    caught: ["Citation check in code", "valid-citation rate per stratum"],
    step: 1,
  },
  {
    id: "fields",
    name: "Request fields",
    current: ["temperature 0.2 accepted", "the same request for months"],
    candidate: ["Request rejected: 400", "non-default temperature"],
    caught: ["Contract tests", "every field, every route"],
    step: 1,
  },
  {
    id: "abstain",
    name: "Abstentions",
    current: ["Abstains: no chunk says it", "the intern's board question"],
    candidate: ["Answers from memory", "plausible and unsupported"],
    caught: ["Persona, unanswerable cases", "expected behaviour: abstain"],
    step: 2,
  },
  {
    id: "ground",
    name: "Grounding",
    current: ["Every claim in the chunks", "faithfulness 0.91"],
    candidate: ["Adds a remembered detail", "'codes are 8 digits'"],
    caught: ["Claim-level faithfulness", "limit: at least 0.90"],
    step: 2,
  },
  {
    id: "length",
    name: "Answer length",
    current: [`${SCALE_COST.answerTokens} answer tokens`, `${SCALE_COST.searched.toFixed(5)} USD a question`],
    candidate: [`${ANSWER_TOKENS_CANDIDATE} answer tokens`, `${longerAnswerUsd.toFixed(5)} USD: over the limit`],
    caught: ["Cost and length per stratum", `limit ${COST_LIMIT.toFixed(4)} USD`],
    step: 3,
  },
  {
    id: "tokens",
    name: "Tokenizer",
    current: [
      `${fmt(PROMPT.total)} prompt tokens`,
      `${fmt(Math.round(SCALE_TRAFFIC.promptTokensPeakPerSecond))} a second at peak`,
    ],
    candidate: [
      `${fmt(Math.round(candidatePrompt))} for the same text`,
      `${TOKEN_RATIO.toFixed(2)} times: ${fmt(Math.round(candidatePeak))} a second`,
    ],
    caught: ["Usage fields, not estimates", "cost and tokens-a-minute limit"],
    step: 3,
  },
];

const COL = {
  name: { x: 20, w: 140 },
  current: { x: 172, w: 215 },
  candidate: { x: 399, w: 215 },
  caught: { x: 626, w: 234 },
} as const;
const rowY = (i: number) => 44 + i * 62;
const BOX_H = 46;

const headers: LayoutShape[] = (
  [
    ["h-name", COL.name, "What changes"],
    ["h-current", COL.current, "Current model"],
    ["h-candidate", COL.candidate, "Candidate"],
    ["h-caught", COL.caught, "Caught by"],
  ] as const
).map(([id, c, label]) => ({ id, type: "text", x: c.x, y: 14, w: c.w, h: 22, label, tone: RAG_TONE.infra, step: 1 }));

const rows: LayoutShape[] = ROWS.flatMap((r, i): LayoutShape[] => {
  const y = rowY(i);
  return [
    {
      id: `name-${r.id}`,
      type: "box",
      x: COL.name.x,
      y,
      w: COL.name.w,
      h: BOX_H,
      label: r.name,
      tone: RAG_TONE.infra,
      fill: "soft",
      step: r.step,
    },
    {
      id: `cur-${r.id}`,
      type: "box",
      x: COL.current.x,
      y,
      w: COL.current.w,
      h: BOX_H,
      label: r.current[0],
      sub: r.current[1],
      tone: RAG_TONE.answer,
      step: r.step,
    },
    {
      id: `cand-${r.id}`,
      type: "box",
      x: COL.candidate.x,
      y,
      w: COL.candidate.w,
      h: BOX_H,
      label: r.candidate[0],
      sub: r.candidate[1],
      tone: RAG_TONE.failure,
      fill: "soft",
      step: r.step,
    },
    {
      id: `caught-${r.id}`,
      type: "box",
      x: COL.caught.x,
      y,
      w: COL.caught.w,
      h: BOX_H,
      label: r.caught[0],
      sub: r.caught[1],
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: r.step,
    },
  ];
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Six ways the answers change when the answer model changes, and the check that catches each",
  width: 880,
  height: rowY(ROWS.length - 1) + BOX_H + 20,
  steps: [
    { title: "Shape: citation markers and request fields" },
    { title: "Behaviour: abstentions and grounding" },
    { title: "Size: answer length and the tokenizer" },
  ],
  shapes: [...headers, ...rows],
};

export default spec;
