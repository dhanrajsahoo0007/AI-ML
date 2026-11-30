import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// Prompts That Work: the anatomy of one prompt, for part 2 of Payment Rule Engine. The fragments are the page's
// example prompt (guide/prompts-that-work.mdx), split into its six parts; the right column is the guess each part
// removes. Four tones plus neutral: the place and the change blue, the contract orange, the proof lime, the boundary
// violet, the answer shape neutral.
const TAG_X = 20;
const TAG_W = 130;
const TEXT_X = 160;
const TEXT_W = 440;
const GUESS_X = 615;
const GUESS_W = 255;
const ROW_Y = 48;
const ROW_H = 46;
const ROW_GAP = 10;

const PARTS: { id: string; tag: string; text: string; guess: string; tone: LayoutTone; step: number }[] = [
  {
    id: "where",
    tag: "Where",
    text: "In screening/parser.py,",
    guess: "Removes: which file",
    tone: "blue",
    step: 1,
  },
  {
    id: "what",
    tag: "What",
    text: "implement or_expr and and_expr as recursive\ndescent, one method per grammar rule.",
    guess: "Removes: how much to build",
    tone: "blue",
    step: 1,
  },
  {
    id: "contract",
    tag: "Contract",
    text: '"and" binds tighter than "or": a or b and c means\na or (b and c), and keywords match in any case.',
    guess: "Removes: precedence and case",
    tone: "orange",
    step: 2,
  },
  {
    id: "test",
    tag: "Test",
    text: "Done when tests/test_part2.py and my\ntest_every_combination_of_a_or_b_and_c pass.",
    guess: "Removes: when it is done",
    tone: "lime",
    step: 2,
  },
  {
    id: "boundary",
    tag: "Boundary",
    text: "Touch only lexer.py, parser.py and conditions.py;\nkeep parse() as it is.",
    guess: "Removes: what it may rewrite",
    tone: "violet",
    step: 3,
  },
  {
    id: "answer",
    tag: "Answer shape",
    text: "Reply with the diff only, then any\nassumption you made.",
    guess: "Removes: a wall of prose",
    tone: "neutral",
    step: 3,
  },
];

const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);

const rows: LayoutShape[] = PARTS.flatMap((p, i): LayoutShape[] => [
  {
    id: `tag-${p.id}`,
    type: "box",
    x: TAG_X,
    y: rowY(i),
    w: TAG_W,
    h: ROW_H,
    label: p.tag,
    tone: p.tone,
    fill: "pastel",
    step: p.step,
  },
  {
    id: `text-${p.id}`,
    type: "box",
    x: TEXT_X,
    y: rowY(i),
    w: TEXT_W,
    h: ROW_H,
    label: p.text,
    tone: p.tone,
    highlight: p.id === "contract" ? true : undefined,
    step: p.step,
  },
  {
    id: `guess-${p.id}`,
    type: "text",
    x: GUESS_X,
    y: rowY(i) + 12,
    w: GUESS_W,
    h: 22,
    label: p.guess,
    tone: p.tone,
    step: p.step,
  },
]);

const FOOT_Y = rowY(PARTS.length) + 6;

const head = (id: string, x: number, w: number, label: string): LayoutShape => ({
  id,
  type: "text",
  x,
  y: 14,
  w,
  h: 22,
  label,
  tone: "neutral",
  step: 1,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The anatomy of a prompt that works",
  width: 880,
  height: FOOT_Y + 34,
  steps: [
    { title: "Where and what: the place and the one change", covers: "Scope" },
    { title: "The contract and the test that proves it", covers: "The rule and done" },
    { title: "The boundary and the shape of the answer", covers: "Diff size" },
  ],
  shapes: [
    head("head-part", TAG_X, TAG_W, "Part"),
    head("head-text", TEXT_X, TEXT_W, "The prompt, as typed"),
    head("head-guess", GUESS_X, GUESS_W, "The guess it removes"),
    ...rows,
    {
      id: "foot",
      type: "text",
      x: TAG_X,
      y: FOOT_Y,
      w: 840,
      h: 22,
      label: "Six parts in six lines. Only the contract is about the problem; the rest bound the change.",
      tone: "neutral",
      step: 3,
    },
  ],
};

export default spec;
