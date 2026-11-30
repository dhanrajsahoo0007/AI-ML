import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Rounding once versus rounding each delivery, with the repo's own numbers.
//   Bodhi, 19.90 an hour (data/events.jsonl lines 9 and 11):
//     LK-2002, 45 minutes: 19.90 * 2700 / 3600 = 14.925  -> 14.93 if rounded alone
//     LK-2004, 15 minutes: 19.90 *  900 / 3600 =  4.975  ->  4.98 if rounded alone
//     exact sum 19.900 -> 19.90 once; rounded lines 14.93 + 4.98 = 19.91
//     (checks/test_part1.py test_two_deliveries_that_make_one_hour_cost_one_hours_pay)
//   The sample weekend, 18 billed deliveries (solution report vs trap t1-round-per-delivery report):
//     first payout run: exact 137.485 -> 137.49 once; rounded lines add to 137.53
//     ALL line: exact 228.6500 -> 228.65 once; rounded lines add to 228.71
//   Planted bug B1 (quantize with no rounding argument, half even): the first run pays 137.48.
//   Trap t2 (float hours): Decimal(19.90 * 0.25) is 4.97499999..., which rounds to 4.97.
const LABEL_X = 20;
const LABEL_W = 220;
const COL_X = [256, 436, 616];
const COL_W = 170;
const ROW_H = 36;

const header = (id: string, i: number, label: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "text",
  x: COL_X[i],
  y: 50,
  w: COL_W,
  h: 22,
  label,
  tone,
  step,
});

const rowLabel = (id: string, y: number, label: string, step: number): LayoutShape => ({
  id,
  type: "box",
  x: LABEL_X,
  y,
  w: LABEL_W,
  h: ROW_H,
  label,
  tone: "neutral",
  step,
});

const cell = (
  id: string,
  i: number,
  y: number,
  label: string,
  tone: LayoutTone,
  step: number,
  highlight?: boolean
): LayoutShape => ({
  id,
  type: "cell",
  x: COL_X[i],
  y,
  w: COL_W,
  h: ROW_H,
  label,
  tone,
  highlight: highlight ? true : undefined,
  step,
});

const R1 = 80;
const R2 = 124;
const R3 = 168;
const R4 = 246;
const R5 = 290;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Rounding once versus rounding each delivery",
  width: 810,
  height: 400,
  steps: [
    { title: "Two of Bodhi's deliveries, priced exactly", covers: "pay_for" },
    { title: "Round each line, then add: 19.91", covers: "trap t1" },
    { title: "Add the exact amounts, round once: 19.90", covers: "money.py rule 4" },
    { title: "The sample weekend: 4 cents in one run, 6 in all", covers: "the report" },
    { title: "Two more ways to lose the cent", covers: "bug B1, trap t2" },
  ],
  shapes: [
    {
      id: "title",
      type: "text",
      x: LABEL_X,
      y: 14,
      w: 766,
      h: 22,
      label: "Bodhi at 19.90 an hour, Friday 27 March: two deliveries that add up to exactly one hour",
      tone: "neutral",
      step: 1,
    },
    header("head-exact", 0, "Exact, from pay_for", "blue", 1),
    header("head-each", 1, "Round each line", "red", 2),
    header("head-once", 2, "Round once", "green", 3),

    rowLabel("row-2002", R1, "LK-2002, 45 min", 1),
    cell("exact-2002", 0, R1, "14.925", "blue", 1),
    rowLabel("row-2004", R2, "LK-2004, 15 min", 1),
    cell("exact-2004", 0, R2, "4.975", "blue", 1),

    cell("each-2002", 1, R1, "14.93", "orange", 2),
    cell("each-2004", 1, R2, "4.98", "orange", 2),
    rowLabel("row-pair", R3, "Both: one hour of work", 2),
    cell("each-pair", 1, R3, "19.91", "red", 2, true),

    cell("exact-pair", 0, R3, "19.900", "blue", 3),
    cell("once-pair", 2, R3, "19.90", "green", 3, true),

    {
      id: "weekend-head",
      type: "text",
      x: LABEL_X,
      y: 216,
      w: 766,
      h: 22,
      label: "The same choice over the sample weekend: 18 billed deliveries, two payout runs",
      tone: "neutral",
      step: 4,
    },
    rowLabel("row-run", R4, "First payout run", 4),
    cell("exact-run", 0, R4, "137.485", "blue", 4),
    cell("each-run", 1, R4, "137.53", "red", 4),
    cell("once-run", 2, R4, "137.49", "green", 4),
    rowLabel("row-all", R5, "Weekend, the ALL line", 4),
    cell("exact-all", 0, R5, "228.6500", "blue", 4),
    cell("each-all", 1, R5, "228.71", "red", 4, true),
    cell("once-all", 2, R5, "228.65", "green", 4, true),

    {
      id: "half-even",
      type: "text",
      x: LABEL_X,
      y: 340,
      w: 766,
      h: 22,
      label: "No rounding mode: quantize(CENT) uses the context's half even, so 137.485 pays 137.48 (bug B1).",
      tone: "red",
      step: 5,
    },
    {
      id: "float",
      type: "text",
      x: LABEL_X,
      y: 366,
      w: 766,
      h: 22,
      label: "A float in the middle: 19.90 * 0.25 is 4.97499999... in binary, so 4.975 becomes 4.97 (trap t2).",
      tone: "red",
      step: 5,
    },
  ],
};

export default spec;
