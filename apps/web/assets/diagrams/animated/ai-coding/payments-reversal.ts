import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Reversal as a compensating entry, on the grader's own example
// (checks.test_part4_reversal.TestReversals.test_a_reversal_keeps_the_payment_and_adds_one_entry_to_each_history):
// noor 70.00 and tomas 5.00 deposited, noor pays tomas 26.30 by mistake (payment id pay-1 in solution/), tomas sends
// it back. Histories are newest first, as history() returns them. Each panel lines entries up by kind, so the payment
// row sits at the same height in all three: the reference adds a row on top; trap t6 leaves a hole.
// Values were printed by running solution/ and traps/t6-reverse-by-deleting on that example.
const PANEL_W = 240;
const PANEL_X = [140, 410, 680];
const ROW_H = 40;
const ROW_GAP = 6;
const NOOR_Y = 100;
const TOMAS_Y = 300;
const rowY = (base: number, row: number) => base + row * (ROW_H + ROW_GAP);

type Entry = { label: string; sub: string };
type Panel = {
  id: string;
  title: string;
  tone: "neutral" | "red" | "green";
  step: number;
  noor: (Entry | null)[];
  tomas: (Entry | null)[];
  noorFoot: string;
  tomasFoot: string;
};

const PANELS: Panel[] = [
  {
    id: "before",
    title: "Before: pay-1, sent by mistake",
    tone: "neutral",
    step: 1,
    noor: [null, { label: "payment -26.30", sub: "to tomas, pay-1" }, { label: "deposit 70.00", sub: "from the bank" }],
    tomas: [null, { label: "payment 26.30", sub: "from noor, pay-1" }, { label: "deposit 5.00", sub: "from the bank" }],
    noorFoot: "balance 43.70 = history sum",
    tomasFoot: "balance 31.30 = history sum",
  },
  {
    id: "t6",
    title: "Wrong: delete pay-1 (trap t6)",
    tone: "red",
    step: 2,
    noor: [null, null, { label: "deposit 70.00", sub: "from the bank" }],
    tomas: [null, null, { label: "deposit 5.00", sub: "from the bank" }],
    noorFoot: "70.00 = sum, but pay-1 is gone",
    tomasFoot: "5.00 = sum, but pay-1 is gone",
  },
  {
    id: "ref",
    title: "Right: add two reversals",
    tone: "green",
    step: 3,
    noor: [
      { label: "reversal 26.30", sub: "from tomas, pay-1" },
      { label: "payment -26.30", sub: "to tomas, pay-1" },
      { label: "deposit 70.00", sub: "from the bank" },
    ],
    tomas: [
      { label: "reversal -26.30", sub: "to noor, pay-1" },
      { label: "payment 26.30", sub: "from noor, pay-1" },
      { label: "deposit 5.00", sub: "from the bank" },
    ],
    noorFoot: "balance 70.00 = history sum",
    tomasFoot: "balance 5.00 = history sum",
  },
];

const entryShapes = (p: Panel, x: number, who: "noor" | "tomas", base: number): LayoutShape[] =>
  p[who].flatMap((e, row) => {
    if (!e) return [];
    const added = p.id === "ref" && row === 0;
    const shape: LayoutShape = {
      id: `${p.id}-${who}-${row}`,
      type: "box",
      x,
      y: rowY(base, row),
      w: PANEL_W,
      h: ROW_H,
      label: e.label,
      sub: e.sub,
      tone: added ? "green" : p.tone === "red" ? "red" : "neutral",
      highlight: added ? true : undefined,
      step: p.step,
    };
    return [shape];
  });

const panelShapes: LayoutShape[] = PANELS.flatMap((p, i) => {
  const x = PANEL_X[i];
  const shapes: LayoutShape[] = [
    { id: `head-${p.id}`, type: "text", x, y: 52, w: PANEL_W, h: 22, label: p.title, tone: p.tone, step: p.step },
    ...entryShapes(p, x, "noor", NOOR_Y),
    ...entryShapes(p, x, "tomas", TOMAS_Y),
    {
      id: `foot-${p.id}-noor`,
      type: "text",
      x,
      y: rowY(NOOR_Y, 3) - 2,
      w: PANEL_W,
      h: 22,
      label: p.noorFoot,
      tone: p.tone,
      step: p.step,
    },
    {
      id: `foot-${p.id}-tomas`,
      type: "text",
      x,
      y: rowY(TOMAS_Y, 3) - 2,
      w: PANEL_W,
      h: 22,
      label: p.tomasFoot,
      tone: p.tone,
      step: p.step,
    },
  ];
  if (p.id === "t6") {
    shapes.push(
      {
        id: "t6-noor-gone",
        type: "text",
        x,
        y: rowY(NOOR_Y, 1) + 9,
        w: PANEL_W,
        h: 22,
        label: "pay-1 entry deleted",
        tone: "red",
        step: 2,
      },
      {
        id: "t6-tomas-gone",
        type: "text",
        x,
        y: rowY(TOMAS_Y, 1) + 9,
        w: PANEL_W,
        h: 22,
        label: "pay-1 entry deleted",
        tone: "red",
        step: 2,
      }
    );
  }
  return shapes;
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Reversal as a compensating entry",
  width: 940,
  height: rowY(TOMAS_Y, 3) + 60,
  steps: [
    { title: "noor pays tomas 26.30 by mistake: pay-1" },
    { title: "Wrong: delete pay-1's two entries (trap t6)" },
    { title: "Right: two new reversal entries; pay-1 stays", covers: "Append-only history" },
  ],
  shapes: [
    { id: "who-noor", type: "text", x: 20, y: rowY(NOOR_Y, 1) + 9, w: 100, h: 22, label: "noor", tone: "neutral" },
    { id: "who-tomas", type: "text", x: 20, y: rowY(TOMAS_Y, 1) + 9, w: 100, h: 22, label: "tomas", tone: "neutral" },
    {
      id: "newest",
      type: "text",
      x: 20,
      y: 14,
      w: 900,
      h: 22,
      label: "Histories newest first, as history() returns them.",
      tone: "neutral",
    },
    ...panelShapes,
  ],
};

export default spec;
