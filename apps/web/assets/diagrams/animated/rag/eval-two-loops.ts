import type { DiagramSpec } from "@/components/diagrams/types";
import { fmt, RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_COST } from "@/components/diagrams/presets/rag-scale";

// Two evaluation loops at the archive's traffic (presets/rag-scale.ts). The offline loop (top band) runs the golden
// set on every change and a release gate decides; the online loop (bottom band) judges a sample of live answers and
// sends the weak ones to people. Three links join them: the gate hands its scores down as the baseline the live
// judge compares against; people's labels from the review queue calibrate the judge; reviewed failures become new
// golden questions.
//
// Steps (six): 1 the offline loop (golden set, run, score, gate) · 2 the gate ships to production · 3 a sample of
// live traffic · 4 an LLM judge scores it against the shipped baseline · 5 low scores go to a review queue, whose
// labels calibrate the judge · 6 reviewed failures join the golden set.
//
// Numbers (all from SCALE_COST, rag-scale.ts; illustrative volumes):
// - SCALE_COST.judgedPerDay = 1,000,000 questions a day × 1% = 10,000 answers a day.
// - SCALE_COST.judgePerDay = 10,000 × (2,515 input tokens × 2.00 + 150 output tokens × 10.00 USD a million) = 65.3 USD.
// The golden set size (200) is the page's existing illustrative number (eval-loop.ts EVAL.goldenQuestions).
//
// Grid: columns x 90 | 265 | 440 | 615 | 790 (cards 150 wide); rows y 100 (offline band, zone 44–156) and 340 (online
// band, zone 284–396). Edges between neighbouring cards (25 px gaps) carry no label. The three links between the bands are vertical at x 440 and 615 (labels in the empty gap
// between the bands); the production → sample edge is vertical at x 790; the review → golden edge runs left along
// the online row and up at x 90, past the empty x 265 slot.
// Colour (three tones plus neutral): golden questions orange, retrieval-and-judge scores lime, the live judge green;
// the run, gate, production, sample and review queue neutral. The release gate is the accent. No red: nothing fails.
// No external facts in this figure.

const X = [90, 265, 440, 615, 790] as const;
const ROW = { offline: 100, online: 340 } as const;
const W = 150;
const GOLDEN_QUESTIONS = 200; // illustrative, as eval-loop.ts

const spec: DiagramSpec = {
  title: "Two evaluation loops: the golden set before release, a judged sample of live traffic after",
  width: 880,
  height: 420,
  steps: [
    { title: "Offline: every change runs the golden set and meets the gate" },
    { title: "The gate ships the change to production" },
    { title: "Online: a sample of live answers is drawn" },
    { title: "An LLM judge scores the sample against the shipped baseline" },
    { title: "Low scores go to people, whose labels calibrate the judge" },
    { title: "Reviewed failures become new golden questions" },
  ],
  zones: [
    { id: "offline", title: "Offline: before release", tone: RAG_TONE.infra, x: 6, y: 44, w: 868, h: 112 },
    { id: "online", title: "Online: after release", tone: RAG_TONE.infra, x: 6, y: 284, w: 868, h: 112 },
  ],
  nodes: [
    {
      id: "golden",
      label: "Golden set",
      sub: `${GOLDEN_QUESTIONS} questions`,
      icon: "file",
      tone: RAG_TONE.query,
      fill: "pastel",
      x: X[0],
      y: ROW.offline,
      w: W,
    },
    {
      id: "run",
      label: "Run change",
      sub: "full pipeline",
      icon: "pipeline",
      tone: RAG_TONE.infra,
      fill: "soft",
      x: X[1],
      y: ROW.offline,
      w: W,
    },
    {
      id: "score",
      label: "Score",
      sub: "recall + judge",
      icon: "gauge",
      tone: RAG_TONE.rank,
      fill: "pastel",
      x: X[2],
      y: ROW.offline,
      w: W,
    },
    {
      id: "gate",
      label: "Release gate",
      sub: "3 columns",
      icon: "shield-check",
      tone: RAG_TONE.infra,
      accent: true,
      x: X[3],
      y: ROW.offline,
      w: W,
    },
    {
      id: "prod",
      label: "Production",
      sub: `${fmt(SCALE_COST.judgedPerDay * 100)} a day`,
      icon: "server",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[4],
      y: ROW.offline,
      w: W,
    },
    {
      id: "sample",
      label: "Sample 1%",
      sub: `${fmt(SCALE_COST.judgedPerDay)} a day`,
      icon: "dices",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 3,
      x: X[4],
      y: ROW.online,
      w: W,
    },
    {
      id: "judge",
      label: "LLM judge",
      sub: `${Math.round(SCALE_COST.judgePerDay)} USD a day`,
      icon: "scale",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 4,
      x: X[3],
      y: ROW.online,
      w: W,
    },
    {
      id: "review",
      label: "Review queue",
      sub: "low scores",
      icon: "users",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 5,
      x: X[2],
      y: ROW.online,
      w: W,
    },
  ],
  edges: [
    { from: "golden", to: "run", packet: true },
    { from: "run", to: "score", packet: true, delay: 0.5 },
    { from: "score", to: "gate", packet: true, delay: 1.0 },
    { from: "gate", to: "prod", packet: true, delay: 1.5 },
    { from: "prod", to: "sample", label: "live answers", packet: true, delay: 2.0 },
    { from: "sample", to: "judge", packet: true, delay: 2.5 },
    { from: "gate", to: "judge", label: "baseline", dashed: true },
    { from: "judge", to: "review", packet: true, delay: 3.0 },
    { from: "review", to: "score", label: "calibrate", dashed: true },
    {
      from: "review",
      to: "golden",
      label: "new golden questions",
      packet: true,
      delay: 3.5,
      step: 6,
      via: [[X[0], ROW.online]],
      labelAt: 0.3,
    },
  ],
};

export default spec;
