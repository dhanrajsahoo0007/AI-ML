import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ROLE_TONE, block, vector } from "@/components/diagrams/presets/transformer";

// How BERT builds the input of one token, as three table lookups and a sum, in five steps. Step 1 packs our own
// sentence pair, "my tea is scalding" / "let it cool", into one sequence of 11 tokens with their positions; steps 2 to
// 4 follow one token, "tea" (sentence A, position 2), into the token, segment and position tables; step 5 adds the
// three rows. "scalding" is split into the WordPiece pieces "scald" and "##ing" (illustrative; the real vocabulary
// may split it differently). The composition is ours; the facts follow Devlin et al. (2018, arXiv 1810.04805 v2),
// cited in the page text:
// - §3: WordPiece embeddings with a 30,000-token vocabulary; pieces that continue a word start with "##".
// - §3: the first token of every sequence is [CLS]; sentence pairs are packed into one sequence and separated by
//   [SEP]; a learned segment embedding marks every token as sentence A or B ([CLS] and the first [SEP] are A, the
//   final [SEP] is B).
// - §3: a token's input is the sum of its token, segment and position embeddings.
// - §A.2: position embeddings are learned, for up to 512 positions (unlike the fixed sinusoids of Vaswani et al.,
//   2017, §3.5).
// - §3: each embedding has H values, 768 for BERT-Base.

const SENT_A = ["[CLS]", "my", "tea", "is", "scald", "##ing", "[SEP]"];
const SENT_B = ["let", "it", "cool", "[SEP]"];
const TOKENS = [...SENT_A, ...SENT_B];
const FOCUS = 2; // "tea"

const SEG_TONE: Record<"A" | "B", LayoutTone> = { A: "teal", B: "violet" };
const segOf = (i: number): "A" | "B" => (i < SENT_A.length ? "A" : "B");

const CHIP_X = 64;
const PITCH = 68;
const CHIP_W = 60;
const CHIP_Y = 52;
const chipX = (i: number) => CHIP_X + i * PITCH;

const TABLE_Y = 150;
const ROW_Y = 252;
const SUM_Y = 340;
const CELL = 16;
const CELLS = 8; // drawn cells standing for 768 values

const text = (id: string, x: number, y: number, w: number, label: string, step: number, h = 20, tone?: LayoutTone) =>
  ({ id, type: "text", x, y, w, h, label, tone: tone ?? "neutral", step }) as LayoutShape;

const TABLES: { id: string; x: number; label: string; sub: string; row: string; tone: LayoutTone; step: number }[] = [
  {
    id: "tok",
    x: 64,
    label: "Token table",
    sub: "30,000 rows × 768",
    row: 'row "tea"',
    tone: ROLE_TONE.embedding,
    step: 2,
  },
  { id: "seg", x: 330, label: "Segment table", sub: "2 rows: A and B", row: "row A", tone: SEG_TONE.A, step: 3 },
  {
    id: "pos",
    x: 596,
    label: "Position table",
    sub: "512 learned rows",
    row: "row 2",
    tone: ROLE_TONE.position,
    step: 4,
  },
];
const ROW_X = (x: number) => x + 100 - (CELLS * CELL) / 2;

const shapes: LayoutShape[] = [
  // Step 1: the pair packed into one sequence, positions under each token.
  ...TOKENS.flatMap((t, i): LayoutShape[] => [
    {
      id: `chip-${i}`,
      type: "box",
      x: chipX(i),
      y: CHIP_Y,
      w: CHIP_W,
      h: 30,
      label: t,
      tone: SEG_TONE[segOf(i)],
      fill: "pastel",
      quiet: i !== 0,
    },
    text(`p-${i}`, chipX(i), CHIP_Y + 32, CHIP_W, String(i), 1, 18),
  ]),
  text("pos-label", 4, CHIP_Y + 32, 56, "position", 1, 18),

  // Steps 2 to 4: one row from each table, for "tea".
  ...TABLES.flatMap((t): LayoutShape[] => [
    block(`${t.id}-table`, "block", t.x, TABLE_Y, { w: 200, h: 56, label: t.label, sub: t.sub, step: t.step }),
    { id: `${t.id}-pick`, type: "arrow", x: t.x + 100, y: TABLE_Y + 60, w: 0, h: ROW_Y - TABLE_Y - 66, step: t.step },
    ...vector(`${t.id}-row`, ROW_X(t.x), ROW_Y, CELLS, t.tone, { cell: CELL, step: t.step }),
    text(`${t.id}-row-label`, t.x + 20, ROW_Y + CELL + 4, 160, t.row, t.step, 18, t.tone),
  ]),
  {
    id: "focus>tok",
    type: "arrow",
    x: chipX(FOCUS) + CHIP_W / 2,
    y: CHIP_Y + 52,
    w: 164 - chipX(FOCUS) - CHIP_W / 2,
    h: TABLE_Y - CHIP_Y - 56,
    step: 2,
  },
  { id: "plus-1", type: "circle", x: 330 - 33, y: ROW_Y + CELL / 2, w: 22, symbol: "plus", tone: "neutral", step: 3 },
  { id: "plus-2", type: "circle", x: 596 - 33, y: ROW_Y + CELL / 2, w: 22, symbol: "plus", tone: "neutral", step: 4 },

  // Step 5: the sum is the input of the first encoder layer.
  ...vector("sum", 430 - (CELLS * CELL) / 2, SUM_Y, CELLS, ROLE_TONE.attention, { cell: CELL, step: 5 }),
  text("sum-label", 300, SUM_Y + CELL + 4, 260, 'input for "tea": the three rows added, 768 values', 5, 34),
  { id: "rows>sum", type: "arrow", x: 430, y: ROW_Y + 42, w: 0, h: SUM_Y - ROW_Y - 48, step: 5 },
  block("enc", "block", 660, SUM_Y - 17, {
    w: 156,
    h: 50,
    label: "Encoder layer 1",
    sub: "every token, at once",
    step: 5,
  }),
  {
    id: "sum>enc",
    type: "arrow",
    x: 430 + (CELLS * CELL) / 2 + 6,
    y: SUM_Y + CELL / 2,
    w: 660 - 430 - (CELLS * CELL) / 2 - 12,
    h: 0,
    step: 5,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "BERT input: token + segment + position embeddings",
  width: 880,
  height: 400,
  groups: [
    {
      id: "sent-a",
      title: "sentence A",
      tone: SEG_TONE.A,
      x: chipX(0) - 6,
      y: 20,
      w: SENT_A.length * PITCH - 4,
      h: 86,
    },
    {
      id: "sent-b",
      title: "sentence B",
      tone: SEG_TONE.B,
      x: chipX(SENT_A.length) - 6,
      y: 20,
      w: SENT_B.length * PITCH + 4,
      h: 86,
    },
  ],
  shapes,
  steps: [
    { title: "Pack the pair into one sequence" },
    { title: "Look up the token" },
    { title: "Look up its sentence" },
    { title: "Look up its position" },
    { title: "Add the three rows" },
  ],
};

export default spec;
