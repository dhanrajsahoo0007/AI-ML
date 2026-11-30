import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// Finding F1 in PR #57, with the grader's data (checks/test_part3.py, two_accounts): acct-a holds tr-000, tr-002 and
// tr-004 with amounts 10.00, 12.00 and 14.00. The PR's Snapshot keeps list(table.scan()): a new list whose slots are
// the table's own row dicts, and Table.update changes a dict in place, so a read after the update returns 0.01
// (checks.test_part3.TestSnapshotIsolation.test_update_after_open_is_not_seen fails with 0.01 against 14.00).
// Step 3 is the solution (table.select copies the matching rows under the lock at open). Step 4 is the other correct
// design we ran: version rows, where update replaces the dict. Both pass all 54 checks.
const ROWS = [
  { id: "0", label: "tr-000: 10.00" },
  { id: "2", label: "tr-002: 12.00" },
  { id: "4", label: "tr-004: 14.00" },
];
const ROW_Y = [86, 136, 186];
const BOX_H = 36;

const tableBoxes: LayoutShape[] = ROWS.map((r, i) => ({
  id: `t-${r.id}`,
  type: "box",
  x: 40,
  y: ROW_Y[i],
  w: 210,
  h: BOX_H,
  label: r.label,
  tone: "violet",
  step: 1,
}));

const slots: LayoutShape[] = ROWS.map((r, i) => ({
  id: `p-${r.id}`,
  type: "cell",
  x: 330,
  y: ROW_Y[i],
  w: 96,
  h: BOX_H,
  label: `slot ${i}`,
  tone: "orange",
  quiet: i > 0 ? true : undefined,
  step: 1,
}));

const refs: LayoutShape[] = ROWS.map((r, i) => ({
  id: `ref-${r.id}`,
  type: "arrow",
  x: 0,
  y: 0,
  from: `p-${r.id}`,
  to: `t-${r.id}`,
  label: i === 1 ? "same dict" : undefined,
  dashed: true,
  tone: "orange",
  step: 1,
}));

const copies: LayoutShape[] = ROWS.map((r, i) => ({
  id: `c-${r.id}`,
  type: "box",
  x: 610,
  y: ROW_Y[i],
  w: 230,
  h: BOX_H,
  label: `${r.label}, own copy`,
  tone: "green",
  step: 3,
}));

const spec: LayoutSpec = {
  kind: "layout",
  title: "PR #57's snapshot: a new list of the same rows",
  width: 880,
  height: 384,
  groups: [
    { id: "table", title: "Table: live row dicts", tone: "violet", x: 20, y: 40, w: 250, h: 252 },
    { id: "pr", title: "PR #57: list(table.scan())", tone: "orange", x: 300, y: 40, w: 260, h: 252 },
    { id: "fix", title: "Fix: rows copied at open", tone: "green", x: 590, y: 40, w: 270, h: 252 },
  ],
  steps: [
    { title: "The PR's snapshot: a new list whose slots are the table's dicts", covers: "snapshot.py:30" },
    { title: "Another thread updates tr-004 after open; the snapshot reads 0.01", covers: "F1" },
    { title: "The fix: copy the matching rows under the lock before cursor() returns", covers: "solution/" },
    { title: "The other correct design: version rows", covers: "both pass 54 checks" },
  ],
  shapes: [
    ...tableBoxes,
    ...slots,
    ...refs,
    {
      id: "update",
      type: "text",
      x: 40,
      y: 236,
      w: 210,
      h: 22,
      label: "update(): 0.01, in place",
      tone: "red",
      step: 2,
    },
    {
      id: "p-read",
      type: "cell",
      x: 330,
      y: 236,
      w: 210,
      h: BOX_H,
      label: "reads tr-004: 0.01",
      tone: "red",
      highlight: true,
      step: 2,
    },
    ...copies,
    {
      id: "c-read",
      type: "cell",
      x: 610,
      y: 236,
      w: 230,
      h: BOX_H,
      label: "reads tr-004: 14.00",
      tone: "green",
      highlight: true,
      step: 3,
    },
    {
      id: "versions",
      type: "text",
      x: 20,
      y: 312,
      w: 840,
      h: 22,
      label: "Or version rows: update() puts a new dict in the table, and a snapshot of references keeps the old one.",
      tone: "violet",
      step: 4,
    },
    {
      id: "verdict",
      type: "text",
      x: 20,
      y: 342,
      w: 840,
      h: 22,
      label: "Both designs pass all 54 checks. The PR's list of live dicts fails all three update checks.",
      tone: "neutral",
      step: 4,
    },
  ],
};

export default spec;
