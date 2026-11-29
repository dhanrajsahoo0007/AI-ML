import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Blocker F2 as arithmetic. The store costs 2 ms per call plus 0.05 ms per event (README, relay/store.py).
//   sync, 1 event per call:  2.05 ms per call -> 1 / 0.00205 = 488 events/s (README: "near 480")
//   batch 25 (the PR):       3.25 ms per call -> 25 / 0.00325 = 7,692 events/s
//   batch 50 (the fix):      4.50 ms per call -> 50 / 0.0045 = 11,111 events/s
// The README peak is 9,000 events/s per instance. Bars are to scale: 0.05 units per event/s from x = 300.
const X0 = 300;
const SCALE = 0.05;
const BAR_H = 40;

const ROWS = [
  { id: "sync", label: "Sync: 1 per call, 2.05 ms", value: 488, tone: "neutral", step: 1 },
  { id: "b25", label: "PR: 25 per call, 3.25 ms", value: 7692, tone: "red", step: 2 },
  { id: "b50", label: "Fix: 50 per call, 4.5 ms", value: 11111, tone: "green", step: 3 },
] as const;

const rowY = (i: number) => 60 + i * 70;

const shapes: LayoutShape[] = ROWS.flatMap((r, i) => [
  {
    id: `label-${r.id}`,
    type: "text",
    x: 20,
    y: rowY(i) + 10,
    w: 270,
    h: 20,
    label: r.label,
    tone: "neutral",
    step: r.step,
  },
  {
    id: `bar-${r.id}`,
    type: "box",
    x: X0,
    y: rowY(i),
    w: Math.max(24, Math.round(r.value * SCALE)),
    h: BAR_H,
    tone: r.tone,
    fill: "pastel",
    highlight: r.id === "b25" ? true : undefined,
    step: r.step,
  },
  {
    id: `value-${r.id}`,
    type: "text",
    x: X0 + Math.max(24, Math.round(r.value * SCALE)) + 8,
    y: rowY(i) + 10,
    w: 70,
    h: 20,
    label: r.value.toLocaleString("en-US"),
    tone: r.tone,
    step: r.step,
  },
]);

const PEAK_X = X0 + 9000 * SCALE;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Events per second per instance against the README peak",
  width: 960,
  height: 300,
  steps: [
    { title: "The base and the README peak", covers: "488 vs 9,000" },
    { title: "The PR's default, batch 25", covers: "7,692: below peak" },
    { title: "The store's limit, batch 50", covers: "11,111: 23% headroom" },
  ],
  shapes: [
    ...shapes,
    {
      id: "peak",
      type: "path",
      x: 0,
      y: 0,
      points: [
        [PEAK_X, 40],
        [PEAK_X, 270],
      ],
      dashed: true,
      tone: "red",
      step: 1,
    },
    {
      id: "peak-label",
      type: "text",
      x: PEAK_X - 90,
      y: 14,
      w: 180,
      h: 20,
      label: "README peak: 9,000",
      tone: "red",
      step: 1,
    },
    {
      id: "foot",
      type: "text",
      x: 20,
      y: 272,
      w: 600,
      h: 20,
      label: "Cost per store call: 2 ms + 0.05 ms per event, on the fake clock",
      tone: "neutral",
      step: 1,
    },
  ],
};

export default spec;
