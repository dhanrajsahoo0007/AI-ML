import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { LATENCY_MS, RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The answer check as a gate with three exits (page agentic-rag, "Technical mechanics"). A draft answer and the
// signals the check reads; exit 1 supported → answer; exit 2 weak → rewrite, search again, redraft and check again,
// at most once; exit 3 still weak at the cap → abstain, or hand to a person. Then the extra load at peak.
// Steps: 1 the check and its signals · 2 supported · 3 weak: one retry · 4 still weak: abstain or hand off ·
// 5 the budget at peak.
//
// GATE is local to this figure (illustrative; the coordinator may move it into presets/rag-scale.ts). Working:
// - retryShare 10%: answers whose first check is weak. retryPassShare 60%: retried answers that then pass.
// - Still weak after one retry: 10% × 40% = 4% of answers → abstain or hand off.
// - checkMs and rewriteMs: one short model call each, LATENCY_MS.firstToken = 400 ms (as single-shot-vs-agentic.ts
//   takes for a call that writes a short output).
// Derived from presets:
// - One retrieval = embed 20 + search 15 + rerank 120 = 155 ms. First pass = 155 + build 2 + answer 1,500 + check
//   400 = 2,057 ms ≈ 2.1 s. A retry = rewrite 400 + 155 + 2 + 1,500 + check 400 = 2,457 ms, so a retried answer takes
//   4,514 ms ≈ 4.5 s; a second retry would make it 6,971 ms ≈ 7.0 s.
// - Peak retrievals 40.51 a second (SCALE_TRAFFIC). Retries 40.51 × 10% = 4.05 a second: searches 40.5 → 44.6 a
//   second (+10%); model calls +3 per retry (rewrite, redraft, check) = +12.2 a second, on top of the 40.5 checks a
//   second every answer already pays. Abstain or hand off: 40.51 × 4% = 1.62 a second.
// No external facts in the figure (the signals' trust levels are discussed on the page, with sources).
//
// Geometry (860 wide): draft and check on the left (check x 210..340, centre x 275), the four signals stacked under
// the draft; exits on the right in three rows (y 40, 170, 330). Exit arrows leave the check's top and bottom through
// x 275; the retry loop returns along y 150 to the check's top right (x 315), so no lines cross. Budget cells at the
// bottom. Tones (four plus neutral): answer green, signals lime (scores), the retry orange (a rewritten query),
// search violet; the check is the neutral highlight; abstain and hand-off are neutral (a feature, not a failure).

const GATE = {
  retryShare: 0.1,
  retryPassShare: 0.6,
  checkMs: LATENCY_MS.firstToken,
  rewriteMs: LATENCY_MS.firstToken,
  cap: 1,
} as const;

const T = SCALE_TRAFFIC;
const retrievalMs = LATENCY_MS.embedQuery + LATENCY_MS.vectorSearch + LATENCY_MS.rerank100; // 155
const firstPassMs = retrievalMs + LATENCY_MS.buildPrompt + LATENCY_MS.fullAnswer + GATE.checkMs; // 2,057
const retryMs = GATE.rewriteMs + retrievalMs + LATENCY_MS.buildPrompt + LATENCY_MS.fullAnswer + GATE.checkMs; // 2,457
const retriedMs = firstPassMs + retryMs; // 4,514
const twoRetriesMs = firstPassMs + 2 * retryMs; // 6,971
const stillWeakShare = GATE.retryShare * (1 - GATE.retryPassShare); // 0.04
const retriesPerSecond = T.retrievalPeakPerSecond * GATE.retryShare; // 4.05
const searchesPerSecond = T.retrievalPeakPerSecond + retriesPerSecond; // 44.6
const extraCallsPerSecond = retriesPerSecond * 3; // 12.2
const abstainPerSecond = T.retrievalPeakPerSecond * stillWeakShare; // 1.62
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

const CX = 275; // the check's centre
const ROW = { top: 40, mid: 170, bottom: 330, h: 60 } as const;
const EXIT_X = 420;

const arrow = (id: string, from: string, to: string, step: number, extra: Partial<LayoutShape> = {}): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  step,
  ...extra,
});

const signal = (i: number, label: string, sub: string): LayoutShape => ({
  id: `signal-${i}`,
  type: "cell",
  x: 20,
  y: 270 + i * 48,
  w: 200,
  h: 42,
  label,
  sub,
  tone: RAG_TONE.rank,
  fill: "soft",
  step: 1,
});

const BUDGET = { y: 500, w: 266, gap: 11 } as const;
const budget = (i: number, label: string, sub: string): LayoutShape => ({
  id: `budget-${i}`,
  type: "cell",
  x: 20 + i * (BUDGET.w + BUDGET.gap),
  y: BUDGET.y,
  w: BUDGET.w,
  h: 50,
  label,
  sub,
  tone: RAG_TONE.infra,
  step: 5,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The answer check as a gate with three exits",
  width: 860,
  height: BUDGET.y + 66,
  steps: [
    { title: "The check reads the draft, the chunks and four signals" },
    { title: `Supported: the answer goes out (${pct(1 - GATE.retryShare)} of answers)` },
    { title: `Weak: rewrite, search again and redraft, at most ${GATE.cap} retry` },
    { title: `Still weak at the cap: abstain or hand to a person (${pct(stillWeakShare)})` },
    { title: `At peak, ${retriesPerSecond.toFixed(2)} retries a second add searches, model calls and seconds` },
  ],
  shapes: [
    // Step 1: the draft, the check and its signals.
    {
      id: "draft",
      type: "box",
      x: 20,
      y: ROW.mid,
      w: 150,
      h: ROW.h,
      label: "Draft answer",
      sub: "from 5 chunks",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 1,
    },
    {
      id: "check",
      type: "box",
      x: CX - 65,
      y: ROW.mid,
      w: 130,
      h: ROW.h,
      label: "Answer check",
      sub: "supported?",
      tone: RAG_TONE.infra,
      fill: "soft",
      highlight: true,
      step: 1,
    },
    arrow("a-draft", "draft", "check", 1),
    {
      id: "signals-head",
      type: "text",
      x: 20,
      y: 244,
      w: 200,
      h: 20,
      label: "What the check reads",
      tone: RAG_TONE.infra,
      step: 1,
    },
    signal(0, "Reranker scores", "cheap; scales differ by model"),
    signal(1, "Gap between top scores", "cheap; relative, not absolute"),
    signal(2, "Groundedness judge", "draft against chunks; a call"),
    signal(3, "Stated confidence", "calibrate on your own data"),

    // Step 2: exit 1, supported.
    {
      id: "supported",
      type: "box",
      x: EXIT_X,
      y: ROW.top,
      w: 200,
      h: ROW.h,
      label: "Supported: answer",
      sub: `${pct(1 - GATE.retryShare)} of answers, with citations`,
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 2,
    },
    {
      id: "supported-note",
      type: "text",
      x: 640,
      y: ROW.top + 20,
      w: 200,
      h: 20,
      label: `${sec(firstPassMs)} end to end`,
      tone: RAG_TONE.infra,
      step: 2,
    },
    arrow("a-supported", "check", "supported", 2, { via: [[CX, ROW.top + ROW.h / 2]] }),

    // Step 3: exit 2, weak → one retry.
    {
      id: "retry",
      type: "box",
      x: EXIT_X,
      y: ROW.mid,
      w: 130,
      h: ROW.h,
      label: "Weak: retry",
      sub: "rewrite or switch",
      tone: RAG_TONE.query,
      fill: "pastel",
      step: 3,
    },
    {
      id: "re-search",
      type: "cell",
      x: 570,
      y: ROW.mid + 8,
      w: 90,
      h: 44,
      label: `Search\n${retrievalMs} ms`,
      tone: RAG_TONE.store,
      fill: "pastel",
      step: 3,
    },
    {
      id: "redraft",
      type: "cell",
      x: 680,
      y: ROW.mid + 8,
      w: 110,
      h: 44,
      label: "Redraft\n+ check",
      tone: RAG_TONE.answer,
      fill: "soft",
      step: 3,
    },
    arrow("a-retry", "check", "retry", 3),
    arrow("a-re-search", "retry", "re-search", 3),
    arrow("a-redraft", "re-search", "redraft", 3),
    arrow("a-loop", "redraft", "check", 3, {
      dashed: true,
      via: [
        [735, 148],
        [CX + 40, 148],
      ],
      label: `at most ${GATE.cap} retry`,
    }),
    {
      id: "retry-note",
      type: "text",
      x: EXIT_X,
      y: ROW.mid + ROW.h + 6,
      w: 420,
      h: 20,
      label: `${pct(GATE.retryShare)} of answers; +${sec(retryMs)}: the retried answer takes ${sec(retriedMs)}`,
      tone: RAG_TONE.infra,
      step: 3,
    },

    // Step 4: exit 3, still weak at the cap.
    {
      id: "abstain",
      type: "box",
      x: EXIT_X,
      y: ROW.bottom,
      w: 200,
      h: ROW.h,
      label: "Still weak: abstain",
      sub: `${pct(stillWeakShare)}: ${abstainPerSecond.toFixed(1)} a second at peak`,
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 4,
    },
    {
      id: "handoff",
      type: "box",
      x: 640,
      y: ROW.bottom,
      w: 200,
      h: ROW.h,
      label: "Or hand to a person",
      sub: "with the trace attached",
      tone: RAG_TONE.infra,
      step: 4,
    },
    arrow("a-abstain", "check", "abstain", 4, { via: [[CX, ROW.bottom + ROW.h / 2]] }),
    arrow("a-handoff", "abstain", "handoff", 4, { dashed: true }),

    // Step 5: the budget at peak.
    {
      id: "budget-head",
      type: "text",
      x: 20,
      y: BUDGET.y - 28,
      w: 820,
      h: 20,
      label: `At peak: ${T.retrievalPeakPerSecond.toFixed(1)} answers a second × ${pct(GATE.retryShare)} weak = ${retriesPerSecond.toFixed(2)} retries a second`,
      tone: RAG_TONE.infra,
      step: 5,
    },
    budget(
      0,
      `Searches: ${T.retrievalPeakPerSecond.toFixed(1)} → ${searchesPerSecond.toFixed(1)} a second`,
      `+${pct(GATE.retryShare)}, one search per retry`
    ),
    budget(1, `Model calls: +${extraCallsPerSecond.toFixed(1)} a second`, "rewrite, redraft and check per retry"),
    budget(2, `Retried answer: ${sec(retriedMs)}`, `a second retry would make it ${sec(twoRetriesMs)}`),
  ],
};

export default spec;
