import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ROLE_TONE, laneMap } from "@/components/diagrams/presets/transformer";

// Scaled dot-product attention as a strip of matrices for one three-token sentence, "I love tea", read left to right:
// Q and K make a 3 × 3 score table, the table is divided by √d_k, each row goes through softmax, and the weights mix
// the values. Step 5 adds the decoder's case below: the same table masked above the diagonal before the softmax. The
// composition and the worked numbers are ours; the facts follow Vaswani et al. (2017, arXiv 1706.03762 v7), cited in
// the page text:
// - §3.2.1, Eq. 1: Attention(Q, K, V) = softmax(Q Kᵀ / √d_k) V; one softmax per query row.
// - §3.2.2: d_k = d_model / h = 512 / 8 = 64, so √d_k = 8.
// - §3.2.3: in the decoder's self-attention, illegal (future) positions are set to −∞ before the softmax.
//
// Working (illustrative raw scores; 4 drawn columns stand for 64):
//   Q Kᵀ = [[16, 4, 8], [4, 20, 12], [8, 12, 24]] → ÷ 8 = [[2.0, 0.5, 1.0], [0.5, 2.5, 1.5], [1.0, 1.5, 3.0]]
//   softmax rows: e^[2, .5, 1] = [7.389, 1.649, 2.718], Σ 11.756 → [.63, .14, .23]
//                 e^[.5, 2.5, 1.5] = [1.649, 12.182, 4.482], Σ 18.313 → [.09, .67, .24]
//                 e^[1, 1.5, 3] = [2.718, 4.482, 20.086], Σ 27.286 → [.10, .16, .74]
//   masked: row 1 keeps only "I" → [1, 0, 0]; row 2 e^[.5, 2.5] Σ 13.831 → [.12, .88, 0]; row 3 unchanged.

const WORDS = ["I", "love", "tea"];
const RAW = [
  [16, 4, 8],
  [4, 20, 12],
  [8, 12, 24],
];
const SCALE = 8;
const SCALED = RAW.map((row) => row.map((v) => v / SCALE));
const softmax = (row: number[]) => {
  const e = row.map((v) => (Number.isFinite(v) ? Math.exp(v) : 0));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
};
const WEIGHTS = SCALED.map(softmax);
const MASKED = SCALED.map((row, r) => row.map((v, c) => (c > r ? -Infinity : v)));
const MASKED_WEIGHTS = MASKED.map(softmax);

const CELL = 30;
const SMALL = 16;
const TOP = 200;
const LOW = 358;

/** A cell's text: −∞ for a masked score; a weight of exactly 0 or 1 without decimals. */
function fmt(v: number, digits: number) {
  if (!Number.isFinite(v)) return "−∞";
  if (digits === 2 && (v === 0 || v === 1)) return String(v);
  return v.toFixed(digits).replace(/^0\./, ".");
}

/** A grid of labelled cells; `shade` maps a value to 0–1 for the cell's weight. */
function grid(
  id: string,
  x: number,
  y: number,
  values: number[][],
  tone: LayoutTone,
  opts: { digits: number; shade: (v: number) => number; step?: number }
): LayoutShape[] {
  return values.flatMap((row, r) =>
    row.map((v, c): LayoutShape => ({
      id: `${id}-${r}-${c}`,
      type: "cell",
      x: x + c * CELL,
      y: y + r * CELL,
      w: CELL,
      h: CELL,
      tone: Number.isFinite(v) ? tone : ROLE_TONE.masked,
      weight: Number.isFinite(v) ? opts.shade(v) : undefined,
      label: fmt(v, opts.digits),
      quiet: true,
      step: opts.step,
    }))
  );
}

/** A small unlabelled block standing for a 3 × 64 matrix (3 rows, 4 drawn columns). */
function slab(id: string, x: number, y: number, tone: LayoutTone, step?: number): LayoutShape[] {
  return Array.from({ length: 12 }, (_, i) => ({
    id: `${id}-${i}`,
    type: "cell" as const,
    x: x + (i % 4) * SMALL,
    y: y + Math.floor(i / 4) * SMALL,
    w: SMALL,
    h: SMALL,
    tone,
    fill: "pastel" as const,
    quiet: true,
    step,
  }));
}

const text = (id: string, x: number, y: number, w: number, label: string, h = 34, step?: number, tone?: LayoutTone) =>
  ({ id, type: "text", x, y, w, h, label, tone: tone ?? ROLE_TONE.masked, step }) as LayoutShape;
const arrow = (id: string, x: number, y: number, w: number, h: number, label?: string, step?: number): LayoutShape => ({
  id,
  type: "arrow",
  x,
  y,
  w,
  h,
  label,
  step,
});

const X = { qk: 60, scores: 210, scaled: 420, weights: 630, out: 860 };

const shapes: LayoutShape[] = [
  // Locator: our overview in miniature, with every attention box ringed.
  ...laneMap("map", 24, 26, { width: 150, ring: ["enc-attn", "dec-attn", "dec-xattn"] }),
  text(
    "here",
    190,
    34,
    260,
    "the same arithmetic runs in all three\nattention boxes, in every layer",
    34,
    1,
    ROLE_TONE.attention
  ),

  // Step 1: Q and K, one row per token.
  text("q-label", X.qk - 30, TOP - 34, 124, "queries Q, 3 × 64", 22, 1, ROLE_TONE.query),
  ...slab("q", X.qk, TOP, ROLE_TONE.query, 1),
  text("k-label", X.qk - 30, TOP + 66, 124, "keys K, 3 × 64", 22, 1, ROLE_TONE.key),
  ...slab("k", X.qk, TOP + 92, ROLE_TONE.key, 1),
  ...WORDS.map((w, i) => text(`row-${i}`, X.qk - 44, TOP + i * SMALL - 2, 40, w, 20, 1)),
  arrow("qk>scores", X.qk + 72, TOP + 40, X.scores - X.qk - 84, 0, "Q · Kᵀ", 1),
  text("scores-label", X.scores - 10, TOP - 34, 110, "scores, 3 × 3", 22, 1, ROLE_TONE.score),
  ...grid("scores", X.scores, TOP, RAW, ROLE_TONE.score, { digits: 0, shade: (v) => v / 24, step: 1 }),
  ...WORDS.map((w, i) => text(`col-${i}`, X.scores + i * CELL - 5, TOP + 3 * CELL + 4, CELL + 10, w, 18, 1)),

  // Step 2: divide by √d_k.
  arrow("scores>scaled", X.scores + 3 * CELL + 10, TOP + 45, X.scaled - X.scores - 3 * CELL - 20, 0, "÷ √64 = 8", 2),
  text("scaled-label", X.scaled - 10, TOP - 34, 110, "scaled scores", 22, 2, ROLE_TONE.scale),
  ...grid("scaled", X.scaled, TOP, SCALED, ROLE_TONE.scale, { digits: 1, shade: (v) => v / 3, step: 2 }),

  // Step 3: softmax, one row at a time.
  arrow(
    "scaled>weights",
    X.scaled + 3 * CELL + 10,
    TOP + 45,
    X.weights - X.scaled - 3 * CELL - 20,
    0,
    "softmax per row",
    3
  ),
  text("weights-label", X.weights - 20, TOP - 34, 130, "weights, rows sum to 1", 22, 3, ROLE_TONE.weight),
  ...grid("weights", X.weights, TOP, WEIGHTS, ROLE_TONE.weight, { digits: 2, shade: (v) => v, step: 3 }),

  // Step 4: the weights mix the values.
  text("v-label", X.out - 30, TOP + 66, 124, "values V, 3 × 64", 22, 4, ROLE_TONE.value),
  ...slab("v", X.out, TOP + 92, ROLE_TONE.value, 4),
  arrow("weights>out", X.weights + 3 * CELL + 10, TOP + 24, X.out - X.weights - 3 * CELL - 20, 0, "× V", 4),
  text("out-label", X.out - 30, TOP - 34, 124, "output, 3 × 64", 22, 4, ROLE_TONE.attention),
  ...slab("out", X.out, TOP, ROLE_TONE.attention, 4),
  { id: "v>out", type: "arrow", x: X.out + 32, y: TOP + 90, w: 0, h: -38, step: 4 },

  // Step 5: the decoder masks the future before the softmax.
  text(
    "mask-label",
    X.scaled - 210,
    LOW + 20,
    196,
    "decoder self-attention:\n−∞ above the diagonal",
    40,
    5,
    ROLE_TONE.mask
  ),
  arrow("scaled>masked", X.scaled + 45, TOP + 3 * CELL + 26, 0, LOW - TOP - 3 * CELL - 32, undefined, 5),
  ...grid("masked", X.scaled, LOW, MASKED, ROLE_TONE.scale, { digits: 1, shade: (v) => v / 3, step: 5 }),
  arrow(
    "masked>weights",
    X.scaled + 3 * CELL + 10,
    LOW + 45,
    X.weights - X.scaled - 3 * CELL - 20,
    0,
    "softmax per row",
    5
  ),
  ...grid("mweights", X.weights, LOW, MASKED_WEIGHTS, ROLE_TONE.weight, { digits: 2, shade: (v) => v, step: 5 }),
  text(
    "mweights-note",
    X.weights + 3 * CELL + 14,
    LOW + 20,
    150,
    "no weight on a later\ntoken; rows still sum to 1",
    40,
    5
  ),
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Scaled dot-product attention",
  width: 980,
  height: 470,
  shapes,
  steps: [
    { title: "Every query meets every key" },
    { title: "Divide by √d_k" },
    { title: "Softmax turns each row into weights" },
    { title: "The weights mix the values" },
    { title: "In the decoder, mask the future first" },
  ],
};

export default spec;
