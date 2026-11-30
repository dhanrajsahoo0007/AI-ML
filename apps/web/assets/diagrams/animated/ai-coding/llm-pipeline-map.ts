import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";

// LLM categoriser service: the pipeline one request runs, left to right, and what each part adds to each stage.
// Columns are the stages (request, CSV in, prompt, model call, reply checks, output and cost); step 1 is the reading
// pass over the starter, steps 2 to 5 are the four parts. The page shows this figure above the premium break, so the
// two red cells say where to look and what to compare (csv_reader.py's docstring against data/tickets.csv; one call
// priced by hand against usage.py), never what the fix is. Starter facts: handler.handle has no checks, the reader
// is csv_reader.py, prompts.py puts the message in the system prompt, pipeline.py calls complete() with no
// timeout_s and json.loads the reply, usage.Meter prices the tokens. validate.py is the only new file.
const LABEL_X = 20;
const LABEL_W = 96;
const COL_X = 128;
const COL_W = 152;
const COL_GAP = 14;
const HEAD_Y = 36;
const HEAD_H = 56;
const ROW_Y = 124;
const ROW_H = 46;
const ROW_GAP = 8;

const STAGES = [
  { id: "request", label: "Request", sub: "handler.py" },
  { id: "csv", label: "CSV in", sub: "csv_reader.py" },
  { id: "prompt", label: "Prompt", sub: "prompts.py" },
  { id: "call", label: "Model call", sub: "pipeline.py, llm.py" },
  { id: "reply", label: "Reply checks", sub: "validate.py, new" },
  { id: "output", label: "Output and cost", sub: "handler.py, usage.py" },
] as const;

type StageId = (typeof STAGES)[number]["id"];

const ROWS: { id: string; title: string; tone: LayoutTone; cells: Partial<Record<StageId, string>> }[] = [
  {
    id: "read",
    title: "Read first",
    tone: "neutral",
    cells: {
      request: "status codes:\nthe README's table",
      csv: "B1: the docstring\nvs the sample file",
      prompt: "where does the\nmessage sit?",
      call: "llm.py: which errors\ncan succeed again?",
      reply: "json.loads,\nthen used as is",
      output: "B2: price one\ncall by hand",
    },
  },
  {
    id: "p1",
    title: "Part 1",
    tone: "blue",
    cells: {
      request: "400, 404, 405\nbefore any call",
      csv: "fix B1, with\na test first",
      output: "the whole file\nor none",
    },
  },
  {
    id: "p2",
    title: "Part 2",
    tone: "orange",
    cells: {
      request: "not an LLMError:\n500, old file kept",
      call: "timeout_s, 3 tries,\n0.5 s then 1 s",
      output: "failed: the error's\nkind, no category",
    },
  },
  {
    id: "p3",
    title: "Part 3",
    tone: "violet",
    cells: {
      prompt: "screen first; text\nonly in user turn",
      reply: "parse, schema,\nallowed list, ticket",
      output: "rejected: the\nreason, no category",
    },
  },
  {
    id: "p4",
    title: "Part 4",
    tone: "teal",
    cells: {
      call: "4 in flight,\nevery slot used",
      output: "input order, a\nlocked meter, B2",
    },
  },
];

const colX = (i: number) => COL_X + i * (COL_W + COL_GAP);
const rowY = (i: number) => ROW_Y + i * (ROW_H + ROW_GAP);

const stageBoxes: LayoutShape[] = STAGES.map((s, i) => ({
  id: `stage-${s.id}`,
  type: "box",
  x: colX(i),
  y: HEAD_Y,
  w: COL_W,
  h: HEAD_H,
  label: s.label,
  sub: s.sub,
  tone: "neutral",
  step: 1,
}));

const stageArrows: LayoutShape[] = STAGES.slice(1).map((s, i) => ({
  id: `flow-${STAGES[i].id}-${s.id}`,
  type: "arrow",
  x: 0,
  y: 0,
  from: `stage-${STAGES[i].id}`,
  to: `stage-${s.id}`,
  step: 1,
}));

const rowLabels: LayoutShape[] = ROWS.map((r, i) => ({
  id: `row-${r.id}`,
  type: "text",
  x: LABEL_X,
  y: rowY(i) + 12,
  w: LABEL_W,
  h: 22,
  label: r.title,
  tone: r.tone,
  step: i + 1,
}));

const cells: LayoutShape[] = ROWS.flatMap((r, ri) =>
  STAGES.flatMap((s, ci) => {
    const text = r.cells[s.id];
    if (!text) return [];
    const bug = text.startsWith("B1:") || text.startsWith("B2:");
    const shape: LayoutShape = {
      id: `${r.id}-${s.id}`,
      type: "cell",
      x: colX(ci),
      y: rowY(ri),
      w: COL_W,
      h: ROW_H,
      label: text,
      tone: bug ? "red" : r.tone,
      highlight: bug ? true : undefined,
      step: ri + 1,
    };
    return [shape];
  })
);

const FOOT_Y = rowY(ROWS.length) + 6;

const spec: LayoutSpec = {
  kind: "layout",
  title: "LLM categoriser: the pipeline, part by part",
  width: 1130,
  height: FOOT_Y + 64,
  steps: [
    { title: "Read first: one request's path, and where the two planted bugs sit", covers: "the starter" },
    { title: "Part 1: request checks before any call, the CSV read whole", covers: "handler.py, csv_reader.py" },
    { title: "Part 2: a timeout on every call, bounded retries, explicit failures", covers: "pipeline.py" },
    { title: "Part 3: screen the message, move it out of the instructions, check every reply", covers: "validate.py" },
    { title: "Part 4: bounded parallel calls, input order, exact counters", covers: "pipeline.py, usage.py" },
  ],
  shapes: [
    ...stageBoxes,
    ...stageArrows,
    ...rowLabels,
    ...cells,
    {
      id: "foot-bugs",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y,
      w: 1090,
      h: 22,
      label:
        "Red: two planted bugs, both in modules the brief calls done. Compare what each one promises with what it does.",
      tone: "red",
      step: 1,
    },
    {
      id: "foot-shape",
      type: "text",
      x: LABEL_X,
      y: FOOT_Y + 28,
      w: 1090,
      h: 22,
      label:
        "Each part adds checks around the one model call. validate.py is the only new file; llm.py and clock.py never change.",
      tone: "neutral",
      step: 5,
    },
  ],
};

export default spec;
