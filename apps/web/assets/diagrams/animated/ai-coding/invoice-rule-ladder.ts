import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// The rule ladder in solution/armatch/matcher.py: three passes over the whole bank file, strongest evidence first,
// and which rule matched each payment of the sample files. Counts come from
// `python3 -m armatch data/invoices.csv data/payments.jsonl --tolerance 5.00` on starter plus solution:
//   18 payments: 9 name an invoice in the memo, 9 do not.
//   Pass 1, memo: 5 payments applied (6 allocations: BK-1123-03 pays two invoices); 4 apply nothing:
//     BK-1124-01 customer_mismatch, BK-1125-01 and BK-1127-01 already_paid, BK-1127-03 unknown_invoice.
//   Pass 2, exact: 6 of the 9 (BK-1123-02, BK-1124-02, BK-1125-02, BK-1125-03, BK-1125-04, BK-1127-05).
//   Pass 3, tolerance 5.00: 2 of the 3 left (BK-1124-03 to INV-100006, BK-1126-02 to INV-99981).
//   no_match: BK-1127-04 (BRISK, 99.30).
// Step 4 is the reason for passes: BK-1125-03 (25 Nov) takes INV-100002 exactly in pass 2 before BK-1124-03
// (24 Nov, 2401.00) reaches pass 3. invoice-arrival-vs-passes.ts draws the same pair side by side.
const RUNG_X = 20;
const RUNG_W = 230;
const OUT_X = 330;
const OUT_W = 300;
const NUM_X = 650;
const NUM_W = 200;

const rung = (id: string, y: number, label: string, sub: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "box",
  x: RUNG_X,
  y,
  w: RUNG_W,
  h: 56,
  label,
  sub,
  tone,
  fill: "pastel",
  step,
});

const outcome = (id: string, y: number, label: string, sub: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "cell",
  x: OUT_X,
  y,
  w: OUT_W,
  h: 48,
  label,
  sub,
  tone,
  step,
});

const count = (
  id: string,
  y: number,
  label: string,
  sub: string,
  tone: LayoutTone,
  step: number,
  highlight?: boolean
): LayoutShape => ({
  id,
  type: "cell",
  x: NUM_X,
  y,
  w: NUM_W,
  h: 48,
  label,
  sub,
  tone,
  highlight: highlight ? true : undefined,
  step,
});

const arrow = (id: string, from: string, to: string, tone: LayoutTone, step: number, label?: string): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  label,
  tone,
  step,
});

const note = (id: string, y: number, label: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "text",
  x: RUNG_X,
  y,
  w: 830,
  h: 22,
  label,
  tone,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The rule ladder: memo, then exact, then tolerance",
  width: 870,
  height: 626,
  steps: [
    { title: "Pass 1, memo: the memo decides, all or nothing", covers: "part 1 and part 4" },
    { title: "Pass 2, exact: what is owed now, earliest due first", covers: "part 2" },
    { title: "Pass 3, tolerance, then no_match", covers: "part 3" },
    { title: "Why passes: a later exact match keeps its invoice", covers: "the central decision" },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: RUNG_X,
      y: 8,
      w: 830,
      h: 22,
      label: "Each rule runs over the whole bank file, in file order, before the next rule starts",
      tone: "neutral",
      step: 1,
    },
    {
      id: "head-count",
      type: "text",
      x: NUM_X,
      y: 92,
      w: NUM_W,
      h: 22,
      label: "Sample files, tolerance 5.00",
      tone: "neutral",
      step: 1,
    },
    {
      id: "bank",
      type: "box",
      x: RUNG_X,
      y: 44,
      w: RUNG_W,
      h: 48,
      label: "Bank file",
      sub: "18 payments, in arrival order",
      tone: "neutral",
      step: 1,
    },
    rung("memo", 150, "Pass 1: memo", "the memo names our invoices", "blue", 1),
    outcome("memo-pay", 124, "Pay them, earliest due first", "every id ours, the payer's, still owed", "green", 1),
    outcome("memo-none", 184, "Apply nothing, give a reason", "unknown, another payer's, or paid", "orange", 1),
    count("n-memo-pay", 124, "5 payments", "6 allocations", "green", 1),
    count("n-memo-none", 184, "4 payments", "1 unknown, 1 other payer, 2 paid", "orange", 1),
    arrow("a-bank", "bank", "memo", "neutral", 1, "each payment, file order"),
    arrow("a-memo-pay", "memo", "memo-pay", "green", 1),
    arrow("a-memo-none", "memo", "memo-none", "orange", 1),

    rung("exact", 280, "Pass 2: exact", "no id: owes exactly this now", "teal", 2),
    outcome("exact-pay", 284, "Earliest due, then file order", "what it owes now, not the file's balance", "green", 2),
    count("n-exact", 284, "6 payments", "BK-1125-03 among them", "green", 2),
    arrow("a-memo-exact", "memo", "exact", "teal", 2, "9 with no id"),
    arrow("a-exact-pay", "exact", "exact-pay", "green", 2),

    rung("tol", 400, "Pass 3: tolerance", "no id: within 5.00 of it", "violet", 3),
    outcome("tol-pay", 404, "Earliest due, not the closest", "inclusive, in Decimal", "green", 3),
    count("n-tol", 404, "2 payments", "BK-1124-03, BK-1126-02", "green", 3),
    {
      id: "none",
      type: "box",
      x: RUNG_X,
      y: 500,
      w: RUNG_W,
      h: 48,
      label: "no_match",
      sub: "1 payment: BK-1127-04",
      tone: "red",
      step: 3,
    },
    arrow("a-exact-tol", "exact", "tol", "violet", 3, "3 left"),
    arrow("a-tol-pay", "tol", "tol-pay", "green", 3),
    arrow("a-tol-none", "tol", "none", "red", 3, "1 left"),

    note(
      "why-1",
      566,
      "BK-1125-03 (25 Nov, 2400.00) takes INV-100002 exactly in pass 2, before BK-1124-03 (24 Nov) reaches pass 3.",
      "teal",
      4
    ),
    note(
      "why-2",
      592,
      "So a weaker rule never takes an invoice that a stronger rule gives to a later payment in the same file.",
      "green",
      4
    ),
  ],
};

export default spec;
