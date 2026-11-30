import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Arrival order against strongest rule first, on MOSSFERN's rows of the sample files (starter/data/), tolerance 5.00.
//   invoices.csv: INV-99981 due 2026-11-07 owes 2048.30; INV-100002 due 2026-11-10 owes 2400.00;
//                 INV-100006 due 2026-12-02 owes 2403.50.
//   payments.jsonl (no invoice id in any memo): BK-1124-03 2026-11-24 2401.00; BK-1125-03 2026-11-25 2400.00;
//                 BK-1126-02 2026-11-26 2043.30.
// Every number below was printed by `python3 -m armatch data/invoices.csv data/payments.jsonl --tolerance 5.00`,
// run on starter plus solution (right column) and on starter plus solution plus traps/t3-arrival-order (left):
//   solution: BK-1124-03,INV-100006,tolerance,2401.00   BK-1125-03,INV-100002,exact,2400.00
//             invoice INV-100006 part_paid 2.50; summary exact 6, tolerance 2, unapplied 2491.20, 2184.20 owed
//   trap:     BK-1124-03,INV-100002,tolerance,2400.00   BK-1125-03,INV-100006,tolerance,2400.00
//             payment BK-1124-03 1.00 unapplied; invoice INV-100006 part_paid 3.50;
//             summary exact 5, tolerance 3, unapplied 2492.20, 2185.20 owed
//   both:     BK-1126-02,INV-99981,tolerance,2043.30 (a difference of exactly 5.00), INV-99981 part_paid 5.00
const PAY_X = 20;
const PAY_W = 210;
const LEFT_X = 246;
const RIGHT_X = 562;
const COL_W = 300;
const ROW_H = 52;
const ROWS = [140, 204, 268];
const SUM_Y = 340;

const invoiceBox = (id: string, x: number, label: string, sub: string): LayoutShape => ({
  id,
  type: "box",
  x,
  y: 40,
  w: 260,
  h: 48,
  label,
  sub,
  tone: "neutral",
  step: 1,
});

const payment = (id: string, row: number, label: string, sub: string): LayoutShape => ({
  id,
  type: "box",
  x: PAY_X,
  y: ROWS[row],
  w: PAY_W,
  h: ROW_H,
  label,
  sub,
  tone: "violet",
  step: 1,
});

const result = (
  id: string,
  x: number,
  y: number,
  label: string,
  sub: string,
  tone: LayoutTone,
  step: number,
  highlight?: boolean
): LayoutShape => ({
  id,
  type: "cell",
  x,
  y,
  w: COL_W,
  h: ROW_H,
  label,
  sub,
  tone,
  highlight: highlight ? true : undefined,
  step,
});

const note = (id: string, y: number, label: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "text",
  x: PAY_X,
  y,
  w: 842,
  h: 22,
  label,
  tone,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Arrival order or strongest rule first: MOSSFERN's payments",
  width: 880,
  height: 500,
  steps: [
    { title: "Three open invoices, three payments with no invoice id", covers: "the sample files" },
    { title: "Arrival order: BK-1124-03 takes INV-100002 by tolerance", covers: "traps/t3-arrival-order" },
    { title: "BK-1125-03 then misses its exact match", covers: "traps/t3-arrival-order" },
    { title: "Passes: the exact pass gives INV-100002 to BK-1125-03", covers: "the solution" },
    { title: "Then the tolerance pass: BK-1124-03 pays INV-100006", covers: "the solution" },
    { title: "What finance sees in the summary", covers: "stderr of both runs" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: PAY_X,
      y: 8,
      w: 842,
      h: 22,
      label: "MOSSFERN at a 5.00 tolerance: three open invoices, and three payments whose memos name no invoice",
      tone: "neutral",
      step: 1,
    },
    invoiceBox("inv-99981", 20, "INV-99981", "due 7 Nov, owes 2048.30"),
    invoiceBox("inv-100002", 310, "INV-100002", "due 10 Nov, owes 2400.00"),
    invoiceBox("inv-100006", 600, "INV-100006", "due 2 Dec, owes 2403.50"),
    {
      id: "head-pay",
      type: "text",
      x: PAY_X,
      y: 110,
      w: PAY_W,
      h: 22,
      label: "Bank file, in order",
      tone: "violet",
      step: 1,
    },
    payment("pay-1", 0, "BK-1124-03", "24 Nov, 2401.00"),
    payment("pay-2", 1, "BK-1125-03", "25 Nov, 2400.00"),
    payment("pay-3", 2, "BK-1126-02", "26 Nov, 2043.30"),

    {
      id: "head-left",
      type: "text",
      x: LEFT_X,
      y: 110,
      w: COL_W,
      h: 22,
      label: "Arrival order, one payment at a time",
      tone: "red",
      step: 2,
    },
    result("left-1", LEFT_X, ROWS[0], "INV-100002, tolerance", "2400.00 applied, 1.00 unapplied", "red", 2, true),
    result("left-2", LEFT_X, ROWS[1], "INV-100006, tolerance", "2400.00 applied, 3.50 left open", "red", 3, true),
    result("left-3", LEFT_X, ROWS[2], "INV-99981, tolerance", "2043.30 applied, 5.00 left open", "neutral", 3),

    {
      id: "head-right",
      type: "text",
      x: RIGHT_X,
      y: 110,
      w: COL_W,
      h: 22,
      label: "Strongest rule first, one pass per rule",
      tone: "green",
      step: 4,
    },
    result("right-2", RIGHT_X, ROWS[1], "INV-100002, exact", "2400.00 applied, paid in full", "green", 4, true),
    result("right-1", RIGHT_X, ROWS[0], "INV-100006, tolerance", "2401.00 applied, 2.50 left open", "green", 5),
    result("right-3", RIGHT_X, ROWS[2], "INV-99981, tolerance", "2043.30 applied, 5.00 left open", "neutral", 5),

    {
      id: "sum-label",
      type: "box",
      x: PAY_X,
      y: SUM_Y,
      w: PAY_W,
      h: ROW_H,
      label: "Summary, all 18",
      sub: "printed on stderr",
      tone: "neutral",
      step: 6,
    },
    result("sum-left", LEFT_X, SUM_Y, "exact 5, tolerance 3", "unapplied 2492.20, owed 2185.20", "red", 6),
    result("sum-right", RIGHT_X, SUM_Y, "exact 6, tolerance 2", "unapplied 2491.20, owed 2184.20", "green", 6),

    note(
      "why-left",
      412,
      "Arrival order: BK-1124-03 takes the earliest-due invoice in range, the one BK-1125-03 pays exactly a day later.",
      "red",
      3
    ),
    note(
      "why-right",
      438,
      "Passes: the exact pass covers the whole file before any tolerance match, so BK-1125-03 keeps INV-100002.",
      "green",
      5
    ),
    note(
      "same",
      464,
      "Same files, same tolerance. Printed by the solution, and by traps/t3-arrival-order laid on top of it.",
      "neutral",
      6
    ),
  ],
};

export default spec;
