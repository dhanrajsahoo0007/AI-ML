import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Offset versus keyset page tokens on the repo's real data: acct-fernhill in data/transfers.json, newest first, page
// size 5, as `python3 -m rowkit data/transfers.json acct-fernhill --page-size 5` prints it. Every id below comes from
// our runs of statement_page: the starter (offset token {"offset":5,"v":1}) and starter + solution (keyset token after
// (1773486767, tr-b05f4a)), with one write between the two page requests. Step 3: a payout inserts a newer transfer.
// Step 4, instead: expire-holds deletes tr-a9fcf2, a pending hold listed on page 1.
const CELL_W = 76;
const CELL_H = 34;
const GAP = 4;
const LEFT_X = 16;
const RIGHT_X = 464;
const GROUP_W = 420;
const PAD = 12;

const PAGE1 = ["tr-e051a4", "tr-db64c8", "tr-a9fcf2", "tr-d3d23b", "tr-b05f4a"];
const KEYSET_PAGE2 = ["tr-da6df2", "tr-9f5c3d", "tr-996f9a", "tr-8e927f", "tr-f31b70"];
const OFFSET_AFTER_INSERT = ["tr-b05f4a", "tr-da6df2", "tr-9f5c3d", "tr-996f9a", "tr-8e927f"];
const OFFSET_AFTER_DELETE = ["tr-9f5c3d", "tr-996f9a", "tr-8e927f", "tr-f31b70", "tr-f3b4c7"];

function row(
  prefix: string,
  groupX: number,
  y: number,
  ids: string[],
  tone: LayoutTone,
  step: number,
  mark?: string
): LayoutShape[] {
  return ids.map((id, i) => ({
    id: `${prefix}-${i}`,
    type: "cell",
    x: groupX + PAD + i * (CELL_W + GAP),
    y,
    w: CELL_W,
    h: CELL_H,
    label: id,
    tone: id === mark ? "red" : tone,
    highlight: id === mark ? true : undefined,
    quiet: i > 0 ? true : undefined,
    step,
  }));
}

function text(id: string, x: number, y: number, w: number, label: string, tone: LayoutTone, step: number): LayoutShape {
  return { id, type: "text", x, y, w, h: 22, label, tone, step };
}

const Y_P1 = 82;
const Y_INSERT = 166;
const Y_P2 = 222;
const Y_DELETE = 304;
const Y_P2B = 360;

const spec: LayoutSpec = {
  kind: "layout",
  title: "Offset versus keyset tokens under writes",
  width: 900,
  height: 444,
  groups: [
    { id: "offset", title: "Offset token: the starter", tone: "orange", x: LEFT_X, y: 24, w: GROUP_W, h: 404 },
    { id: "keyset", title: "Keyset token: the fix", tone: "teal", x: RIGHT_X, y: 24, w: GROUP_W, h: 404 },
  ],
  steps: [
    { title: "Page 1 is the same; only the token differs", covers: "five newest transfers" },
    { title: "A payout inserts a newer transfer before page 2", covers: "the duplicate" },
    { title: "Page 2 after the insert", covers: "tr-b05f4a listed twice" },
    { title: "Instead, expire-holds deletes tr-a9fcf2", covers: "tr-da6df2 never listed" },
  ],
  shapes: [
    text("o-p1-head", LEFT_X + PAD, Y_P1 - 26, 396, "Page 1, newest first", "neutral", 1),
    ...row("o-p1", LEFT_X, Y_P1, PAGE1, "orange", 1),
    text("o-token", LEFT_X + PAD, Y_P1 + 42, 396, 'next_token: {"offset":5,"v":1}', "orange", 1),
    text("k-p1-head", RIGHT_X + PAD, Y_P1 - 26, 396, "Page 1, newest first", "neutral", 1),
    ...row("k-p1", RIGHT_X, Y_P1, PAGE1, "teal", 1),
    text("k-token", RIGHT_X + PAD, Y_P1 + 42, 396, "next_token: after (1773486767, tr-b05f4a)", "teal", 1),

    text("o-insert", LEFT_X + PAD, Y_INSERT, 396, "Insert tr-new001 above tr-e051a4", "neutral", 2),
    text("k-insert", RIGHT_X + PAD, Y_INSERT, 396, "Insert tr-new001 above tr-e051a4", "neutral", 2),

    ...row("o-p2", LEFT_X, Y_P2, OFFSET_AFTER_INSERT, "orange", 3, "tr-b05f4a"),
    text("o-p2-say", LEFT_X + PAD, Y_P2 + 42, 396, "Skip 5 now lands one row early: tr-b05f4a twice", "red", 3),
    ...row("k-p2", RIGHT_X, Y_P2, KEYSET_PAGE2, "teal", 3),
    text("k-p2-say", RIGHT_X + PAD, Y_P2 + 42, 396, "Rows after tr-b05f4a: every row once", "green", 3),

    text("o-delete", LEFT_X + PAD, Y_DELETE, 396, "Or delete tr-a9fcf2, listed on page 1", "neutral", 4),
    text("k-delete", RIGHT_X + PAD, Y_DELETE, 396, "Or delete tr-a9fcf2, listed on page 1", "neutral", 4),
    ...row("o-p2b", LEFT_X, Y_P2B, OFFSET_AFTER_DELETE, "orange", 4),
    text("o-p2b-say", LEFT_X + PAD, Y_P2B + 42, 396, "Skip 5 now lands one row late: tr-da6df2 never listed", "red", 4),
    ...row("k-p2b", RIGHT_X, Y_P2B, KEYSET_PAGE2, "teal", 4),
    text("k-p2b-say", RIGHT_X + PAD, Y_P2B + 42, 396, "The same page 2: the key did not move", "green", 4),
  ],
};

export default spec;
