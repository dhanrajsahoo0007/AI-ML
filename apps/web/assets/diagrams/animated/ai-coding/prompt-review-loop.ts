import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { AGENT_TONE } from "@/components/diagrams/presets/agents";

// The loop that works in an AI-assisted round: six stations on an ellipse, clockwise from the left, built the same
// way as the agents preset's loopRing (which has fixed agent stations, so it cannot carry these labels).
// Tones from the agents legend: you (planning, explaining) orange, the model green, checks lime, reading neutral.
const CX = 380;
const CY = 190;
const RX = 250;
const RY = 112;
const W = 132;
const H = 46;

const round = (v: number) => Math.round(v * 10) / 10;
const at = (deg: number, k = 1): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [round(CX + k * RX * Math.cos(a)), round(CY + k * RY * Math.sin(a))];
};

const STATIONS: { id: string; label: string; tone: LayoutTone; step: number }[] = [
  { id: "read", label: "Read the\ncode", tone: AGENT_TONE.infra, step: 1 },
  { id: "plan", label: "Plan one\nchange", tone: AGENT_TONE.task, step: 1 },
  { id: "prompt", label: "Send a\nsmall prompt", tone: AGENT_TONE.model, step: 2 },
  { id: "review", label: "Review\nthe diff", tone: AGENT_TONE.check, step: 2 },
  { id: "run", label: "Run the\ntests", tone: AGENT_TONE.check, step: 3 },
  { id: "say", label: "Say what\nyou did", tone: AGENT_TONE.task, step: 3 },
];
const n = STATIONS.length;
const angle = (i: number) => 180 + (i * 360) / n;

const boxes: LayoutShape[] = STATIONS.map((s, i) => {
  const [x, y] = at(angle(i));
  return {
    id: s.id,
    type: "box",
    x: round(x - W / 2),
    y: round(y - H / 2),
    w: W,
    h: H,
    label: s.label,
    tone: s.tone,
    fill: "pastel",
    highlight: s.id === "review" ? true : undefined,
    step: s.step,
  };
});

const ring: LayoutShape[] = STATIONS.map((s, i) => {
  const next = STATIONS[(i + 1) % n];
  return {
    id: `a-${s.id}`,
    type: "arrow",
    x: 0,
    y: 0,
    from: s.id,
    to: next.id,
    via: [at(angle(i + 0.5), 1.12)],
    label: next.id === "read" ? "next change" : undefined,
    dashed: next.id === "read" ? true : undefined,
    step: Math.max(s.step, next.step),
  };
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The loop that works: one small change per lap",
  width: 760,
  height: 380,
  steps: [
    { title: "Before any prompt: read, then plan one change", covers: "Scoping and planning" },
    { title: "Prompt small, then review what came back", covers: "Owning the code" },
    { title: "Run the tests and say what you did", covers: "Verifying, communication" },
  ],
  shapes: [
    ...boxes,
    ...ring,
    {
      id: "fail",
      type: "arrow",
      x: 0,
      y: 0,
      from: "run",
      to: "prompt",
      label: "a test fails",
      tone: "red",
      dashed: true,
      step: 3,
    },
    {
      id: "centre",
      type: "text",
      x: CX - 150,
      y: CY - 12,
      w: 200,
      h: 24,
      label: "One small change per lap",
      tone: "neutral",
      step: 1,
    },
  ],
};

export default spec;
