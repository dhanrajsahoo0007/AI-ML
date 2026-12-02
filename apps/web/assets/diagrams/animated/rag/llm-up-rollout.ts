import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// Shipping a new answer model or prompt at the archive (page rag-scenario-llm-upgrade, "Architecture"): bundle 41
// (current model on a pinned ID + prompt p12) serves; bundle 42 (candidate model on a pinned ID + prompt p13) goes
// through shadow, a staged canary with automatic rollback, the cut-over and a rollback window. Retrieval is
// unchanged, so both bundles read the same TOP_K 5 chunks. Bundle and prompt labels are illustrative (as on
// rollback-blue-green-deployment).
//
// Steps: 1 today (registry pins model ID and prompt version; bundle 41 takes 100%) · 2 shadow on SHADOW_SHARE 5% of
// searched questions, answers to the guardrails and judge only · 3 canary 1% of users, sticky by user · 4 ramp 5%, 25%,
// 50% · 5 a guardrail trips: weight back to 0% in one change · 6 cut-over: 100% on bundle 42, bundle 41 kept callable ·
// 7 retire bundle 41 after ROLLBACK_DAYS 14.
// Local constants (ILLUSTRATIVE): SHADOW_SHARE 0.05, CANARY [1, 5, 25, 50] %, ROLLBACK_DAYS 14, CUTOVER_DAY 15.
// From the presets: SCALE_TRAFFIC.peakPerSecond 57.9 messages a second; SCALE_COST.searchedPerDay 700,000, so the
// shadow is 700,000 × 5% = 35,000 searched questions a day.
//
// Grid: columns x 95 | 300 | 520 | 765, rows y 70 | 200 | 330. Bundles 41 and 42 stacked at the right with the
// guardrails between them, so both bundles feed it with short vertical edges and its rollback edge runs straight
// back to the router. Cards 150 wide, right column 170. The two short edges on the left (gaps under 80) carry no label.
// Colour (four tones plus neutral): search violet (stores), both bundles green (the LLM and the answer; bundle 42 the
// accent), guardrails lime (checks and scores), the rollback edge red; questions, router, registry and retirement
// neutral.
// Facts on the page, not drawn: Anthropic ramp limits and pinned snapshot IDs; OpenTelemetry gen_ai.response.model;
// all checked 2026-12-02 (see NOTES.md).

const SHADOW_SHARE = 0.05;
const CANARY = [1, 5, 25, 50] as const;
const ROLLBACK_DAYS = 14;
const CUTOVER_DAY = 15;

const shadowPerDay = SCALE_COST.searchedPerDay * SHADOW_SHARE; // 35,000

const X = [95, 300, 520, 765] as const;
const ROW = { top: 70, mid: 200, bottom: 330 } as const;

const spec: DiagramSpec = {
  title: "Shipping a new answer model: shadow, staged canary, automatic rollback, cut-over",
  width: 880,
  height: 400,
  steps: [
    { title: "Today: bundle 41 answers every question; the registry pins its model ID and prompt version" },
    {
      title: `Shadow: ${SHADOW_SHARE * 100}% of searched questions (${fmt(shadowPerDay)} a day) also go to bundle 42; only the checks see its answers`,
    },
    { title: `Canary: ${CANARY[0]}% of users, sticky by user, get bundle 42's answers` },
    { title: `Ramp: ${CANARY.slice(1).join("%, ")}%, each stage held until its sample is in` },
    { title: "A guardrail trips: the router sends 0% to bundle 42 in one change" },
    { title: `Cut-over on day ${CUTOVER_DAY}: 100% on bundle 42; bundle 41 stays callable for rollback` },
    { title: `Retire: after ${ROLLBACK_DAYS} days with no rollback, bundle 41 is released` },
  ],
  zones: [],
  nodes: [
    {
      id: "questions",
      label: "Questions",
      sub: `${SCALE_TRAFFIC.peakPerSecond.toFixed(1)} a second`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[0],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "search",
      label: "Search",
      sub: `same ${TOP_K} chunks`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[1],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "registry",
      label: "Registry",
      sub: "pinned versions",
      icon: "registry",
      tone: RAG_TONE.infra,
      x: X[1],
      y: ROW.top,
      w: 150,
    },
    {
      id: "router",
      label: "Bundle router",
      sub: "sticky by user",
      icon: "split",
      tone: RAG_TONE.infra,
      x: X[2],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "b41",
      label: "Bundle 41",
      sub: "model A, prompt p12",
      icon: "model",
      tone: RAG_TONE.answer,
      fill: "pastel",
      x: X[3],
      y: ROW.top,
      w: 170,
    },
    {
      id: "guard",
      label: "Guardrails",
      sub: "judge, p95, cost",
      icon: "scale",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 2,
      x: X[3],
      y: ROW.mid,
      w: 170,
    },
    {
      id: "b42",
      label: "Bundle 42",
      sub: "model B, prompt p13",
      icon: "model",
      tone: RAG_TONE.answer,
      accent: true,
      step: 2,
      x: X[3],
      y: ROW.bottom,
      w: 170,
    },
    {
      id: "retire",
      label: "Release 41",
      sub: `after ${ROLLBACK_DAYS} days`,
      icon: "archive",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 7,
      x: X[2],
      y: ROW.top,
      w: 150,
    },
  ],
  edges: [
    // Step 1: today.
    { from: "questions", to: "search", packet: true },
    { from: "search", to: "router", packet: true, delay: 0.6 },
    { from: "registry", to: "router", label: "pinned", dashed: true },
    { from: "router", to: "b41", label: "100%", packet: true, delay: 1.2, until: 2 },

    // Step 2: shadow.
    { from: "router", to: "b42", label: "copy", dashed: true, step: 2, until: 2 },
    { from: "b41", to: "guard", label: "sample", dashed: true, step: 2 },
    { from: "b42", to: "guard", label: "answers", dashed: true, step: 2 },

    // Steps 3 and 4: canary, then the ramp.
    { from: "router", to: "b41", label: `${100 - CANARY[0]}%`, packet: true, step: 3, until: 3 },
    { from: "router", to: "b42", label: `canary ${CANARY[0]}%`, packet: true, step: 3, until: 3 },
    { from: "router", to: "b41", label: "the rest", packet: true, step: 4, until: 4 },
    { from: "router", to: "b42", label: `${CANARY[1]}% → ${CANARY[3]}%`, packet: true, step: 4, until: 4 },

    // Step 5: automatic rollback.
    { from: "guard", to: "router", label: "rollback", tone: RAG_TONE.failure, packet: true, step: 5, until: 5 },
    { from: "router", to: "b41", label: "100%", packet: true, step: 5, until: 5 },

    // Step 6: cut-over, bundle 41 kept callable.
    { from: "router", to: "b42", label: "100%", packet: true, step: 6 },
    { from: "router", to: "b41", label: "rollback", dashed: true, step: 6, until: 6 },

    // Step 7: retire.
    { from: "retire", to: "b41", label: "release", dashed: true },
  ],
};

export default spec;
