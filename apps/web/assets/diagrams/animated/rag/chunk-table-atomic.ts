import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, QUESTIONS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";

// Tables as atomic units (page document-processing-chunking, "Core concepts" › "Tables as atomic units"). One help
// article table, then one long table, chunked three ways. Stepper, 3 steps, one band per step:
//
// Step 1, fixed window (400 tokens, no overlap): the help article "Account recovery options" holds a 4-row table
//   "Ways to recover access" (Option | Time) at tokens 340 to 415 (illustrative). The cut at token 400
//   (CORPUS.chunkTokens) lands in row 3, so chunk 2 opens with "1 day" and "ID check | 2 days": numbers with no
//   header and, for "1 day", no option (red).
// Step 2, kept whole: a structure-aware chunker moves the cut to the table's first token (340), so chunk 2 holds the
//   caption, the header and all 4 rows.
// Step 3, a long table split by rows: the help centre's error-code table (illustrative) has 120 rows of about 12
//   tokens each, codes E1200 to E1319. Working: 120 × 12 = 1,440 tokens, far over 400. Each piece repeats the
//   caption and header (20 tokens) and takes 30 rows: 20 + 30 × 12 = 380 tokens ≤ 400; 120 ÷ 30 = 4 pieces.
//   QUESTIONS.keyword ("What does error E1234 mean?") lands in piece 2 (E1230 to E1259), which still carries
//   "Code | Meaning" (highlighted).
//
// Geometry: width 860. Row labels x 4, w 150. Panels from x 170: two of w 320 (x 170 and 520, the cut line at 505)
// in bands 1 and 2; four pieces of w 155 with a gap of 15 in band 3. Table cells 24 tall with a 2 px gap; chunk
// outlines are paths, so cells sit inside them without overlapping a box.
// Tones (two plus neutral): table text blue (header pastel, rows soft), what breaks red, labels neutral.
// No external facts: every number here is illustrative or from presets/rag.ts.

/** The small table in one help article (illustrative). Token offsets in the article. */
const SMALL = { startToken: 340, endToken: 415, rows: 4 } as const;
/** The long error-code table (illustrative). */
const LONG = { rows: 120, tokensPerRow: 12, headerTokens: 20, rowsPerPiece: 30, firstCode: 1200 } as const;
const LONG_TOKENS = LONG.rows * LONG.tokensPerRow; // 1,440
const PIECES = LONG.rows / LONG.rowsPerPiece; // 4
const PIECE_TOKENS = LONG.headerTokens + LONG.rowsPerPiece * LONG.tokensPerRow; // 380
if (PIECE_TOKENS > CORPUS.chunkTokens) throw new Error("a table piece must fit in one chunk");
const ASKED = Number(QUESTIONS.keyword.match(/E(\d+)/)?.[1] ?? 1234);
const ASKED_PIECE = Math.floor((ASKED - LONG.firstCode) / LONG.rowsPerPiece); // 1 (the second piece)

const ROWS: [string, string][] = [
  ["Backup code", "2 minutes"],
  ["Recovery email", "1 hour"],
  ["Support call", "1 day"],
  ["ID check", "2 days"],
];

const LX = 4;
const PX = [170, 520] as const;
const PW = 320;
const CUT_X = 505;
const COL = [{ w: 170 }, { w: 108 }] as const;
const CELL_H = 24;
const GAP = 2;
const BAND = [30, 236, 444] as const;

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  step: number,
  tone: LayoutTone = RAG_TONE.infra,
  h = 18
): LayoutShape => ({ id, type: "text", x, y, w, h, label, tone, step });

const cell = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  step: number,
  opts: Partial<LayoutShape> = {}
): LayoutShape => ({ id, type: "cell", x, y, w, h: CELL_H, label, tone: RAG_TONE.text, step, ...opts });

/** A rectangle outline drawn as a path, for a chunk boundary. */
const outline = (id: string, x: number, y: number, w: number, h: number, step: number, tone: LayoutTone) => ({
  id,
  type: "path" as const,
  x: 0,
  y: 0,
  points: [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ] as [number, number][],
  tone,
  step,
});

/** One table row (or part of one) from (x, y). `only` draws just one column. */
const row = (
  id: string,
  x: number,
  y: number,
  cells: [string, string],
  step: number,
  opts: { header?: boolean; tone?: LayoutTone; only?: 0 | 1 } = {}
): LayoutShape[] =>
  ([0, 1] as const)
    .filter((c) => opts.only === undefined || opts.only === c)
    .map((c) =>
      cell(`${id}-${c}`, c === 0 ? x : x + COL[0].w + GAP, y, COL[c].w, cells[c], step, {
        fill: opts.header ? "pastel" : "soft",
        tone: opts.tone ?? RAG_TONE.text,
        quiet: c === 1 || undefined,
      })
    );

const rowY = (base: number, i: number) => base + i * (CELL_H + GAP);
const TX = (p: 0 | 1) => PX[p] + 20;

// ── Band 1: fixed window ──
const b1 = BAND[0];
const band1: LayoutShape[] = [
  text("l1", LX, b1 + 60, 150, "Fixed window\n400 tokens", 1, RAG_TONE.infra, 40),
  text("t1a", PX[0], b1, PW, `Chunk 1: tokens 0 to ${fmt(CORPUS.chunkTokens)}`, 1),
  text("t1b", PX[1], b1, PW, `Chunk 2: tokens ${fmt(CORPUS.chunkTokens)} to ${fmt(2 * CORPUS.chunkTokens)}`, 1),
  outline("o1a", PX[0], b1 + 22, PW, 150, 1, RAG_TONE.text),
  outline("o1b", PX[1], b1 + 22, PW, 150, 1, RAG_TONE.failure),
  text("cap1", TX(0), b1 + 30, 280, "Ways to recover access", 1),
  ...row("h1", TX(0), rowY(b1 + 52, 0), ["Option", "Time"], 1, { header: true }),
  ...row("r1a", TX(0), rowY(b1 + 52, 1), ROWS[0], 1),
  ...row("r1b", TX(0), rowY(b1 + 52, 2), ROWS[1], 1),
  ...row("r1c", TX(0), rowY(b1 + 52, 3), ROWS[2], 1, { only: 0 }),
  ...row("r1d", TX(1), b1 + 34, ROWS[2], 1, { only: 1, tone: RAG_TONE.failure }),
  ...row("r1e", TX(1), b1 + 34 + CELL_H + GAP, ROWS[3], 1, { tone: RAG_TONE.failure }),
  text(
    "n1",
    PX[1] + 10,
    b1 + 104,
    PW - 20,
    "No header and no option:\n1 day of what? 2 days of what?",
    1,
    RAG_TONE.failure,
    40
  ),
  {
    id: "cut1",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [CUT_X, b1 + 14],
      [CUT_X, b1 + 180],
    ],
    tone: RAG_TONE.failure,
    dashed: true,
    step: 1,
  },
  text(
    "n1b",
    PX[0],
    b1 + 180,
    690,
    `The table sits at tokens ${fmt(SMALL.startToken)} to ${fmt(SMALL.endToken)}; the cut at ${fmt(CORPUS.chunkTokens)} lands inside row 3`,
    1,
    RAG_TONE.failure
  ),
];

// ── Band 2: kept whole ──
const b2 = BAND[1];
const band2: LayoutShape[] = [
  text("l2", LX, b2 + 70, 150, "Kept whole\ncut at the table", 2, RAG_TONE.infra, 40),
  text("t2a", PX[0], b2, PW, `Chunk 1: tokens 0 to ${fmt(SMALL.startToken)}`, 2),
  text(
    "t2b",
    PX[1],
    b2,
    PW,
    `Chunk 2: tokens ${fmt(SMALL.startToken)} to ${fmt(SMALL.startToken + CORPUS.chunkTokens)}`,
    2
  ),
  outline("o2a", PX[0], b2 + 22, PW, 170, 2, RAG_TONE.text),
  outline("o2b", PX[1], b2 + 22, PW, 170, 2, RAG_TONE.text),
  text(
    "n2a",
    PX[0] + 20,
    b2 + 70,
    280,
    "Section text before the table.\nThe chunker cuts at the\ntable's first token.",
    2,
    RAG_TONE.infra,
    60
  ),
  text("cap2", TX(1), b2 + 30, 280, "Ways to recover access", 2),
  ...row("h2", TX(1), rowY(b2 + 52, 0), ["Option", "Time"], 2, { header: true }),
  ...ROWS.flatMap((r, i) => row(`r2${i}`, TX(1), rowY(b2 + 52, i + 1), r, 2)),
];

// ── Band 3: a long table split by rows ──
const b3 = BAND[2];
const PIECE_W = 155;
const PIECE_GAP = 15;
const pieceX = (i: number) => PX[0] + i * (PIECE_W + PIECE_GAP);
const code = (n: number) => `E${n}`;
const band3: LayoutShape[] = [
  text("l3", LX, b3 + 60, 150, "Long table\nsplit by rows", 3, RAG_TONE.infra, 40),
  text(
    "t3",
    PX[0],
    b3,
    670,
    `Error codes: ${LONG.rows} rows, ${fmt(LONG_TOKENS)} tokens, so ${PIECES} pieces of ${LONG.rowsPerPiece} rows`,
    3
  ),
  ...Array.from({ length: PIECES }, (_, i): LayoutShape[] => {
    const x = pieceX(i);
    const first = LONG.firstCode + i * LONG.rowsPerPiece;
    const last = first + LONG.rowsPerPiece - 1;
    return [
      outline(`o3-${i}`, x, b3 + 22, PIECE_W, 112, 3, RAG_TONE.text),
      text(`cap3-${i}`, x + 5, b3 + 28, PIECE_W - 10, `Error codes (${i + 1} of ${PIECES})`, 3),
      cell(`h3-${i}-0`, x + 6, b3 + 50, 55, "Code", 3, { fill: "pastel", quiet: i > 0 || undefined }),
      cell(`h3-${i}-1`, x + 63, b3 + 50, 86, "Meaning", 3, { fill: "pastel", quiet: true }),
      cell(`rows3-${i}`, x + 6, b3 + 76, 143, `${code(first)} to ${code(last)}`, 3, {
        highlight: i === ASKED_PIECE || undefined,
        quiet: i !== ASKED_PIECE || undefined,
      }),
      text(`tok3-${i}`, x + 5, b3 + 106, PIECE_W - 10, `${fmt(PIECE_TOKENS)} tokens`, 3),
    ];
  }).flat(),
  text(
    "n3",
    PX[0],
    b3 + 142,
    670,
    `Each piece: ${LONG.headerTokens} tokens of caption and header + ${LONG.rowsPerPiece} rows × ${LONG.tokensPerRow} = ${fmt(PIECE_TOKENS)}. "${code(ASKED)}" is in piece ${ASKED_PIECE + 1}, under its header.`,
    3
  ),
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Tables as atomic units",
  width: 860,
  height: b3 + 172,
  steps: [
    { title: `Fixed window: the cut at token ${fmt(CORPUS.chunkTokens)} lands inside row 3` },
    { title: "Kept whole: the cut moves to the table's first token" },
    { title: "Too long for one chunk: split by rows, repeat caption and header" },
  ],
  shapes: [...band1, ...band2, ...band3],
};

export default spec;
