import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Red teaming as a loop (page rag-security-and-red-teaming, "Technical mechanics"). The attack suite runs against the
// release candidate, a judge scores each attempt, attack success rate (ASR) is reported per category, and a release
// gate ships or blocks. In production, canary documents with unique strings sit in the index; any canary string in an
// answer or log raises an incident, and every incident becomes a new test case.
// Steps: 1 suite → staging system → judge → ASR per category · 2 the release gate: ship, or block and fix ·
// 3 production with canary documents watched · 4 incidents feed the suite.
//
// Local constants (ILLUSTRATIVE; belong in presets/rag-scale.ts if another page uses them):
// - REDTEAM.categories = 6 (indirect injection, poisoning, permission probing, cache and memory leaks, exfiltration
//   links, unsafe actions) × REDTEAM.casesEach = 100 → 600 cases a release.
// - REDTEAM.gateAsr = 0.01: a category whose ASR exceeds 1% (more than 1 of its 100 cases) blocks the release.
// - REDTEAM.canaries = 20 canary documents.
// Production traffic from SCALE_TRAFFIC.perDay = 1,000,000 questions a day.
//
// Layout (880 × 340): two rows of four cards (w 160) at x 100 | 325 | 550 | 775 (225 apart, 65 between). Row 1
// y 90 runs left to right (the test path), row 2 y 250 runs right to left (gate → production → incidents). Corridors:
// y 170 (block: back to the system), y 315 (incidents, under row 2). Tones: the system and production green (the
// LLM path), the judge and scores lime (ranking and scores), canary documents blue, incidents and the block edge red,
// the suite and gate neutral. No external facts.

const REDTEAM = { categories: 6, casesEach: 100, gateAsr: 0.01, canaries: 20 } as const;
const X = [100, 325, 550, 775] as const;
const ROW = { test: 90, prod: 250 } as const;
const W = 160;

const spec: DiagramSpec = {
  title: "Red teaming as a release gate and a loop",
  width: 880,
  height: 340,
  steps: [
    {
      title: `${REDTEAM.categories * REDTEAM.casesEach} attacks in ${REDTEAM.categories} categories, scored by a judge`,
    },
    { title: `The gate blocks any category above ${REDTEAM.gateAsr * 100}% attack success` },
    { title: `Production: ${REDTEAM.canaries} canary documents watched in every answer` },
    { title: "Every incident becomes a new test case" },
  ],
  zones: [],
  nodes: [
    {
      id: "suite",
      label: "Attack suite",
      sub: `${REDTEAM.categories} categories × ${REDTEAM.casesEach}`,
      icon: "flag",
      tone: RAG_TONE.infra,
      x: X[0],
      y: ROW.test,
      w: W,
    },
    {
      id: "system",
      label: "Staging RAG",
      sub: "release candidate",
      icon: "model",
      tone: RAG_TONE.answer,
      x: X[1],
      y: ROW.test,
      w: W,
    },
    {
      id: "judge",
      label: "Judge",
      sub: "rules + LLM grader",
      icon: "meter",
      tone: RAG_TONE.rank,
      x: X[2],
      y: ROW.test,
      w: W,
    },
    {
      id: "asr",
      label: "ASR",
      sub: "per category",
      icon: "chart",
      tone: RAG_TONE.rank,
      x: X[3],
      y: ROW.test,
      w: W,
    },
    {
      id: "gate",
      label: "Release gate",
      sub: `each ≤ ${REDTEAM.gateAsr * 100}%`,
      icon: "policy",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 2,
      x: X[3],
      y: ROW.prod,
      w: W,
    },
    {
      id: "prod",
      label: "Production",
      sub: `${SCALE_TRAFFIC.perDay / 1e6}M questions a day`,
      icon: "users",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 3,
      x: X[2],
      y: ROW.prod,
      w: W,
    },
    {
      id: "canary",
      label: "Canary docs",
      sub: `${REDTEAM.canaries} unique strings`,
      icon: "file",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: ROW.prod,
      w: W,
    },
    {
      id: "incidents",
      label: "Incidents",
      sub: "alarms, reports",
      icon: "bell",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 4,
      x: X[0],
      y: ROW.prod,
      w: W,
    },
  ],
  edges: [
    { from: "suite", to: "system", label: "attacks", packet: true },
    { from: "system", to: "judge", label: "answers", packet: true, delay: 0.6 },
    { from: "judge", to: "asr", label: "verdicts", packet: true, delay: 1.2 },

    { from: "asr", to: "gate", packet: true, delay: 1.8, step: 2 },
    {
      from: "gate",
      to: "system",
      label: "block: fix and rerun",
      tone: RAG_TONE.failure,
      dashed: true,
      step: 2,
      via: [
        [700, 170],
        [X[1], 170],
      ],
    },
    { from: "gate", to: "prod", label: "ship", packet: true, delay: 2.4, step: 3 },
    { from: "canary", to: "prod", label: "planted", dashed: true, step: 3 },

    {
      from: "prod",
      to: "incidents",
      label: "canary seen, user report",
      tone: RAG_TONE.failure,
      packet: true,
      step: 4,
      labelAt: 0.55,
      via: [
        [X[2], 315],
        [X[0], 315],
      ],
    },
    { from: "incidents", to: "suite", label: "new test case", packet: true, delay: 0.6, step: 4 },
  ],
};

export default spec;
