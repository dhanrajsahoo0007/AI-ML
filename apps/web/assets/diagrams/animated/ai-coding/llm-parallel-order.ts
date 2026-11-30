import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// checks.test_part4.TestConcurrency.test_output_keeps_the_input_order_when_calls_finish_out_of_order, run on the
// solution and on traps/t5-completion-order (three runs each, the same every time): nine tickets FB-41301 to FB-41309,
// max_in_flight=3, and the grader's Watch(hold="reverse"), which holds calls until 3 wait and then releases the
// highest waiting id first. Watch.finished was FB-41303, 41304, 41305, 41306, 41307, 41308, 41309, 41302, 41301.
// The solution reads futures by position and writes 41301..41309; t5 collects with as_completed and writes the
// finish order, which the check rejects ("Lists differ: ['FB-41303', 'FB-41304', ...").
const LABEL_X = 20;
const LABEL_W = 196;
const CELL_X = 230;
const CELL_W = 74;
const CELL_GAP = 6;
const ROW_H = 40;

const INPUT = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const FINISHED = [3, 4, 5, 6, 7, 8, 9, 2, 1];

const ROWS: { id: string; title: string; order: number[]; y: number; tone: LayoutTone; step: number }[] = [
  { id: "input", title: "Input order", order: INPUT, y: 40, tone: "neutral", step: 1 },
  { id: "finish", title: "Calls finish", order: FINISHED, y: 140, tone: "orange", step: 2 },
  { id: "position", title: "Output, by position", order: INPUT, y: 240, tone: "green", step: 3 },
  { id: "completed", title: "Output, as_completed (t5)", order: FINISHED, y: 340, tone: "red", step: 4 },
];

const cellX = (i: number) => CELL_X + i * (CELL_W + CELL_GAP);

const rowShapes: LayoutShape[] = ROWS.flatMap((r): LayoutShape[] => [
  {
    id: `${r.id}-label`,
    type: "text",
    x: LABEL_X,
    y: r.y + 9,
    w: LABEL_W,
    h: 22,
    label: r.title,
    tone: r.tone,
    step: r.step,
  },
  ...r.order.map((n, i): LayoutShape => ({
    id: `${r.id}-${n}`,
    type: "cell",
    x: cellX(i),
    y: r.y,
    w: CELL_W,
    h: ROW_H,
    label: `FB-4130${n}`,
    tone: r.id === "completed" && n !== INPUT[i] ? "red" : r.tone,
    step: r.step,
  })),
]);

const NOTES: { id: string; y: number; text: string; tone: LayoutTone; step: number }[] = [
  {
    id: "note-slots",
    y: 88,
    text: "max_in_flight=3: three workers, so at most three calls at once. A worker keeps its slot through its retries.",
    tone: "neutral",
    step: 1,
  },
  {
    id: "note-gate",
    y: 188,
    text: "The grader holds calls until three wait, then lets the highest waiting id go first, so calls finish out of order.",
    tone: "orange",
    step: 2,
  },
  {
    id: "note-position",
    y: 288,
    text: "The solution reads each future in the order it was submitted: the file matches the export.",
    tone: "green",
    step: 3,
  },
  {
    id: "note-completed",
    y: 388,
    text: "as_completed yields futures as they finish. With one slot or an instant stub, both rows look the same.",
    tone: "red",
    step: 4,
  },
];

const noteShapes: LayoutShape[] = NOTES.map((n) => ({
  id: n.id,
  type: "text",
  x: LABEL_X,
  y: n.y,
  w: 920,
  h: 22,
  label: n.text,
  tone: n.tone,
  step: n.step,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "Bounded parallel calls, output in input order",
  width: 960,
  height: 426,
  steps: [
    { title: "Nine tickets, three slots", covers: "max_in_flight" },
    { title: "Calls finish out of order under the grader's gate", covers: "finish order" },
    { title: "Results read by position: the input order", covers: "solution" },
    { title: "Results read as they complete: the finish order (trap t5)", covers: "t5" },
  ],
  shapes: [...rowShapes, ...noteShapes],
};

export default spec;
