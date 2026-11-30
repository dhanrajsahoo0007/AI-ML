import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Filter, then aggregate, then paginate: the order of steps inside api.list_books, wrong and right, on the README's
// own example request, GET /books?branch=elm&page_size=5, against the sample in starter/data/.
// Every number was printed by `python3 -m wrenlib` from a copy of starter/ (row A) and of starter plus solution/
// (row B), and by `GET /reports/branches` (row C):
//   starter:  total 23, summary {titles 57, copies 116, available 74, on_loan 42, overdue 1}
//   solution: total 23, summary {titles 23, copies 26, available 18, on_loan 8, overdue 4}
//   branch report, Elm Street: copies 26, available 18, on_loan 8, overdue 4
// Line numbers are the starter's wrenlib/api.py. Tones: stages neutral, the two defects red, the fixed summary green,
// the independent check teal.
const BOX_W = 130;
const BOX_H = 56;
const GAP = 26;
const X0 = 30;
const colX = (i: number) => X0 + i * (BOX_W + GAP);

const stage = (
  id: string,
  col: number,
  y: number,
  label: string,
  sub: string,
  tone: LayoutTone,
  step: number,
  highlight?: boolean
): LayoutShape => ({
  id,
  type: "box",
  x: colX(col),
  y,
  w: BOX_W,
  h: BOX_H,
  label,
  sub,
  tone,
  fill: tone === "neutral" ? undefined : "pastel",
  highlight: highlight ? true : undefined,
  step,
});

const arrow = (id: string, from: string, to: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  tone,
  step,
});

const text = (id: string, y: number, label: string, tone: LayoutTone, step: number): LayoutShape => ({
  id,
  type: "text",
  x: X0,
  y,
  w: 760,
  h: 22,
  label,
  tone,
  step,
});

const A_Y = 96;
const B_Y = 246;
const C_Y = 392;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Filter, then aggregate, then paginate",
  width: 820,
  height: C_Y + BOX_H + 50,
  steps: [
    { title: "The request: Elm Street picked, five rows a page", covers: "the README's example" },
    { title: "The starter: count first, filter later, overdue from the page", covers: "both causes of LIB-212" },
    { title: "The fix: filter, then count, then cut the page", covers: "one list feeds every number" },
    { title: "Check every number against a second source", covers: "the branch report" },
  ],
  shapes: [
    text(
      "head",
      10,
      "GET /books?branch=elm&page_size=5 on the sample: 57 visible titles, 23 of them at Elm Street",
      "neutral",
      1
    ),
    text("a-title", A_Y - 30, "The starter's order: count, then filter, then page", "red", 2),
    stage("a1", 0, A_Y, "All visible rows", "57 in the network", "neutral", 2),
    stage("a2", 1, A_Y, "Summary", "line 36: 57 titles", "red", 2, true),
    stage("a3", 2, A_Y, "Branch filter", "23 titles at Elm", "neutral", 2),
    stage("a4", 3, A_Y, "Page 1", "5 rows", "neutral", 2),
    stage("a5", 4, A_Y, "Overdue", "line 43: 5 rows only", "red", 2, true),
    arrow("a-12", "a1", "a2", "red", 2),
    arrow("a-23", "a2", "a3", "red", 2),
    arrow("a-34", "a3", "a4", "red", 2),
    arrow("a-45", "a4", "a5", "red", 2),
    text(
      "a-out",
      A_Y + BOX_H + 12,
      "Response: total 23, summary 57 titles, 116 copies, 74 available, 42 on loan, 1 overdue",
      "red",
      2
    ),
    text("b-title", B_Y - 30, "The fixed order: filter, then count, then page", "green", 3),
    stage("b1", 0, B_Y, "Scope and filters", "23 titles at Elm", "neutral", 3),
    stage("b2", 1, B_Y, "Summary", "over all 23 titles", "green", 3, true),
    stage("b3", 2, B_Y, "Page 1", "5 rows", "neutral", 3),
    arrow("b-12", "b1", "b2", "green", 3),
    arrow("b-23", "b2", "b3", "green", 3),
    text(
      "b-out",
      B_Y + BOX_H + 12,
      "Response: total 23, summary 23 titles, 26 copies, 18 available, 8 on loan, 4 overdue",
      "green",
      3
    ),
    {
      id: "c1",
      type: "box",
      x: X0,
      y: C_Y,
      w: 2 * BOX_W + GAP,
      h: BOX_H,
      label: "Branch report: Elm Street",
      sub: "26 copies, 18 available, 8 on loan, 4 overdue",
      tone: "teal",
      fill: "pastel",
      step: 4,
    },
    {
      id: "c-note",
      type: "text",
      x: colX(2),
      y: C_Y + 17,
      w: 3 * BOX_W + 2 * GAP,
      h: 22,
      label: "A second source agrees with every copy count in the fixed row",
      tone: "teal",
      step: 4,
    },
  ],
};

export default spec;
