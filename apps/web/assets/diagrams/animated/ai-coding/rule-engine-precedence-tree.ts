import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";

// How `a or b and c` becomes a tree. Step 1: the lexer's tokens. Step 2: the tree the grammar in
// solution/screening/parser.py builds (or_expr made of and_exprs). Step 3: the tree trap t1 builds (one loop, left to
// right). Step 4: the one transaction from checks/test_part2.py test_and_binds_tighter_than_or (a true, b and c
// false), where the two trees disagree. Tones: tokens blue (operands) and orange (keywords), correct tree green,
// trap red.
const TOK_W = 64;
const TOK_H = 36;
const TOK_GAP = 10;
const TOKENS = [
  { id: "t-a", label: "a", tone: "blue" },
  { id: "t-or", label: "or", tone: "orange" },
  { id: "t-b", label: "b", tone: "blue" },
  { id: "t-and", label: "and", tone: "orange" },
  { id: "t-c", label: "c", tone: "blue" },
  { id: "t-end", label: "END", tone: "neutral" },
] as const;
const TOK_X0 = (820 - (TOKENS.length * TOK_W + (TOKENS.length - 1) * TOK_GAP)) / 2;

const tokens: LayoutShape[] = TOKENS.map((t, i) => ({
  id: t.id,
  type: "cell",
  x: TOK_X0 + i * (TOK_W + TOK_GAP),
  y: 44,
  w: TOK_W,
  h: TOK_H,
  label: t.label,
  tone: t.tone,
  step: 1,
}));

const node = (
  id: string,
  label: string,
  x: number,
  y: number,
  tone: "green" | "red" | "blue",
  step: number,
  w = 70
): LayoutShape => ({
  id,
  type: "box",
  x,
  y,
  w,
  h: 36,
  label,
  tone,
  fill: tone === "blue" ? undefined : "pastel",
  step,
});

const edge = (id: string, from: string, to: string, step: number, tone: "green" | "red"): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  tone,
  head: false,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "How a or b and c becomes a tree",
  width: 820,
  height: 470,
  steps: [
    { title: "The lexer turns the condition into tokens", covers: "lexer.tokenize" },
    { title: "The grammar builds a or (b and c)", covers: "or_expr, and_expr" },
    { title: "One left-to-right loop builds (a or b) and c", covers: "trap t1" },
    { title: "One transaction where the two trees disagree", covers: "the test that proves it" },
  ],
  groups: [
    { id: "g-right", title: "What the grammar builds", tone: "green", x: 20, y: 124, w: 380, h: 220 },
    { id: "g-wrong", title: "What one loop builds (trap t1)", tone: "red", x: 420, y: 124, w: 380, h: 220 },
  ],
  shapes: [
    {
      id: "head",
      type: "text",
      x: 50,
      y: 10,
      w: 720,
      h: 22,
      label: "Condition text: a or b and c",
      tone: "neutral",
      step: 1,
    },
    ...tokens,
    {
      id: "legend",
      type: "text",
      x: 20,
      y: 90,
      w: 780,
      h: 22,
      label: 'a is country == "AU", b is channel == "phone", c is card_brand == "paloma"',
      tone: "blue",
      step: 1,
    },

    node("r-or", "or", 160, 156, "green", 2, 100),
    node("r-a", "a", 60, 226, "blue", 2),
    node("r-and", "and", 230, 226, "green", 2, 100),
    node("r-b", "b", 180, 296, "blue", 2),
    node("r-c", "c", 290, 296, "blue", 2),
    edge("re-1", "r-or", "r-a", 2, "green"),
    edge("re-2", "r-or", "r-and", 2, "green"),
    edge("re-3", "r-and", "r-b", 2, "green"),
    edge("re-4", "r-and", "r-c", 2, "green"),
    {
      id: "r-note",
      type: "text",
      x: 20,
      y: 350,
      w: 380,
      h: 22,
      label: "or_expr is made of and_exprs: and binds first",
      tone: "green",
      step: 2,
    },

    node("w-and", "and", 560, 156, "red", 3, 100),
    node("w-or", "or", 470, 226, "red", 3, 100),
    node("w-c", "c", 690, 226, "blue", 3),
    node("w-a", "a", 440, 296, "blue", 3),
    node("w-b", "b", 540, 296, "blue", 3),
    edge("we-1", "w-and", "w-or", 3, "red"),
    edge("we-2", "w-and", "w-c", 3, "red"),
    edge("we-3", "w-or", "w-a", 3, "red"),
    edge("we-4", "w-or", "w-b", 3, "red"),
    {
      id: "w-note",
      type: "text",
      x: 420,
      y: 350,
      w: 380,
      h: 22,
      label: "Folds left to right; every visible test still passes",
      tone: "red",
      step: 3,
    },

    {
      id: "case",
      type: "text",
      x: 20,
      y: 384,
      w: 780,
      h: 22,
      label: "Transaction: country AU (a true), channel online (b false), card tern (c false)",
      tone: "neutral",
      step: 4,
    },
    {
      id: "r-result",
      type: "box",
      x: 130,
      y: 416,
      w: 160,
      h: 40,
      label: "true: block",
      tone: "green",
      highlight: true,
      step: 4,
    },
    {
      id: "w-result",
      type: "box",
      x: 530,
      y: 416,
      w: 160,
      h: 40,
      label: "false: allow",
      tone: "red",
      highlight: true,
      step: 4,
    },
  ],
};

export default spec;
