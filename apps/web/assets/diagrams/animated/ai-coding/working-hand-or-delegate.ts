import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { AGENT_TONE } from "@/components/diagrams/presets/agents";

// Working With the AI: who does what across one round, with Payment Rule Engine as the example. The phases and minutes
// are the scenario's 60-minute plan (scenarios/payment-rule-engine.mdx); the by-hand and delegated items are that
// page's "Do by hand" and "Delegate" lists. One row per phase; step N reveals row N.
// Tones from the agents legend: you orange, the model green, nothing delegated neutral.
const PHASE_X = 20;
const PHASE_W = 120;
const HAND_X = 150;
const HAND_W = 330;
const AI_X = 490;
const AI_W = 350;
const ROW_Y = 50;
const ROW_H = 50;
const ROW_GAP = 8;

const ROWS: { id: string; phase: string; minutes: string; hand: string; ai: string; aiTone: LayoutTone }[] = [
  {
    id: "read",
    phase: "Read",
    minutes: "0 to 3 min",
    hand: "Run the tests; read engine.py\nand loader.py; ask your questions",
    ai: "Nothing yet: no prompt\nbefore you have read the code",
    aiTone: "neutral",
  },
  {
    id: "p1",
    phase: "Part 1",
    minutes: "3 to 15 min",
    hand: "Fix both planted bugs, one line\neach; write the parse() contract",
    ai: "The tokenize() scanner;\nCompare, Field and Literal",
    aiTone: AGENT_TONE.model,
  },
  {
    id: "p2",
    phase: "Part 2",
    minutes: "15 to 28 min",
    hand: "The grammar: or built from and;\nthe 8-row truth-table cases",
    ai: "One method per grammar rule;\nthe And and Or nodes; the asserts",
    aiTone: AGENT_TONE.model,
  },
  {
    id: "p3",
    phase: "Part 3",
    minutes: "28 to 41 min",
    hand: "Name the one new branch;\nlist the inputs that break it",
    ai: "The ( branch in primary()\nand the tests for your inputs",
    aiTone: AGENT_TONE.model,
  },
  {
    id: "p4",
    phase: "Part 4",
    minutes: "41 to 53 min",
    hand: "Decimal from the token text;\ntype checks at load time",
    ai: "Number tokens, the checks,\nthe CLI error handler",
    aiTone: AGENT_TONE.model,
  },
  {
    id: "wrap",
    phase: "Wrap up",
    minutes: "53 to 60 min",
    hand: "Run checks/; explain each layer;\nsay what is left",
    ai: "Nothing: the explanation\nis yours",
    aiTone: "neutral",
  },
];

const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);

const rows: LayoutShape[] = ROWS.flatMap((r, i): LayoutShape[] => [
  {
    id: `phase-${r.id}`,
    type: "box",
    x: PHASE_X,
    y: rowY(i),
    w: PHASE_W,
    h: ROW_H,
    label: r.phase,
    sub: r.minutes,
    tone: "neutral",
    step: i + 1,
  },
  {
    id: `hand-${r.id}`,
    type: "box",
    x: HAND_X,
    y: rowY(i),
    w: HAND_W,
    h: ROW_H,
    label: r.hand,
    tone: AGENT_TONE.task,
    fill: "pastel",
    highlight: r.id === "p2" ? true : undefined,
    step: i + 1,
  },
  {
    id: `ai-${r.id}`,
    type: "box",
    x: AI_X,
    y: rowY(i),
    w: AI_W,
    h: ROW_H,
    label: r.ai,
    tone: r.aiTone,
    fill: r.aiTone === "neutral" ? "paper" : "pastel",
    step: i + 1,
  },
]);

const FOOT_Y = rowY(ROWS.length) + 4;

const spec: LayoutSpec = {
  kind: "layout",
  title: "By hand or delegated, phase by phase: Payment Rule Engine",
  width: 860,
  height: FOOT_Y + 34,
  steps: [
    { title: "Read: 0 to 3 minutes", covers: "Nothing delegated" },
    { title: "Part 1: equality, 3 to 15", covers: "Bugs and contract by hand" },
    { title: "Part 2: and and or, 15 to 28", covers: "Grammar and cases by hand" },
    { title: "Part 3: parentheses, 28 to 41", covers: "One branch" },
    { title: "Part 4: amounts and errors, 41 to 53", covers: "Money type by hand" },
    { title: "Wrap up: 53 to 60", covers: "Nothing delegated" },
  ],
  shapes: [
    {
      id: "head-phase",
      type: "text",
      x: PHASE_X,
      y: 16,
      w: PHASE_W,
      h: 22,
      label: "Phase",
      tone: "neutral",
      step: 1,
    },
    {
      id: "head-hand",
      type: "text",
      x: HAND_X,
      y: 16,
      w: HAND_W,
      h: 22,
      label: "By hand: you",
      tone: AGENT_TONE.task,
      step: 1,
    },
    {
      id: "head-ai",
      type: "text",
      x: AI_X,
      y: 16,
      w: AI_W,
      h: 22,
      label: "Delegated: the AI",
      tone: AGENT_TONE.model,
      step: 1,
    },
    ...rows,
    {
      id: "foot",
      type: "text",
      x: PHASE_X,
      y: FOOT_Y,
      w: 820,
      h: 22,
      label: "Our split, not a company rule: decisions and proofs by hand, the typing delegated.",
      tone: "neutral",
      step: 6,
    },
  ],
};

export default spec;
