import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ROLE_TONE, block } from "@/components/diagrams/presets/transformer";

// BERT's two-stage recipe as three rows that each read left to right, input → encoder → head → answer, with the
// encoder boxes in one column so the reader sees the same weights reused. Built in three steps on our running
// example: (1) masked language model on "the kettle boiled" / "she poured the tea", (2) next-sentence prediction on
// the same forward pass, (3) fine-tuning a copy of the encoder on one review with a new head. The composition is
// ours; the facts follow Devlin et al. (2018, arXiv 1810.04805 v2), cited in the page text:
// - §3: BERT-base is L = 12 layers, H = 768, A = 12 heads, about 110M parameters; WordPiece vocabulary of 30,000;
//   every sequence starts with [CLS] and a pair is separated by [SEP].
// - §3.1 Task #1: some positions are hidden behind [MASK]; only those positions are predicted, by a softmax over the
//   vocabulary on their final vectors. Task #2: the [CLS] vector predicts IsNext / NotNext (50 % real pairs).
// - §A.2: the pre-training loss is the sum of the mean MLM and the mean NSP likelihoods: both heads train together.
// - §3.2, §4.1: fine-tuning starts from the pre-trained weights, updates all of them, and adds only a K × H layer on
//   [CLS]; the pre-training heads are dropped.
// - Simplified: the released code's dense + GELU + LayerNorm transform before the MLM softmax and the tanh pooler
//   before the NSP layer are drawn as one Linear.
//
// Probabilities are illustrative, computed here. MLM: three words shown, the rest of the vocabulary lumped as one
// logit (REST): "boiled" 5.2, whistled 4.1, cooled 2.9, rest 4.3 → 0.544; "tea" 5.5, water 4.2, milk 3.0, rest 4.0 →
// 0.634. NSP: IsNext 2.4 vs NotNext −1.0 → 0.968. Sentiment: positive 1.9 vs negative −1.2 → 0.957. The same logits
// are in src/components/diagrams/presets/llm-families.ts (MLM_PRED, NSP_PRED), which the page's losses quote.

/** Softmax over the shown logits plus a lump for the rest of the vocabulary (omit `rest` for a closed set). */
function softmax(logits: number[], rest?: number) {
  const exps = logits.map(Math.exp);
  const total = exps.reduce((a, b) => a + b, 0) + (rest === undefined ? 0 : Math.exp(rest));
  return exps.map((e) => e / total);
}
const p2 = (p: number) => p.toFixed(2);

const BOILED = softmax([5.2, 4.1, 2.9], 4.3);
const TEA = softmax([5.5, 4.2, 3.0], 4.0);
const NSP = softmax([2.4, -1.0]);
const SENTIMENT = softmax([1.9, -1.2]);

const X = { input: 20, enc: 360, head: 556, answer: 760 };
const ROW = { mlm: 62, nsp: 176, ft: 330 };
const H = 58;

const text = (id: string, x: number, y: number, w: number, label: string, step: number, h = H, tone?: LayoutTone) =>
  ({ id, type: "text", x, y, w, h, label, tone: tone ?? "neutral", step }) as LayoutShape;
const arrow = (id: string, from: string, to: string, step: number, extra: Partial<LayoutShape> = {}): LayoutShape => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  from,
  to,
  step,
  ...extra,
});

const shapes: LayoutShape[] = [
  // Step 1: masked language model.
  block("mlm-in", "block", X.input, ROW.mlm, {
    w: 300,
    h: H,
    label: "[CLS] the kettle [MASK] [SEP]\nshe poured the [MASK] [SEP]",
    step: 1,
  }),
  block("enc", "attention", X.enc, ROW.mlm, { w: 156, h: H, label: "Encoder", sub: "12 layers, both ways", step: 1 }),
  block("mlm-head", "linear", X.head, ROW.mlm, {
    w: 176,
    h: H,
    label: "Linear 768 → 30,000\n+ softmax",
    sub: "at the two [MASK] spots",
    step: 1,
  }),
  text("mlm-out", X.answer, ROW.mlm, 130, `boiled ${p2(BOILED[0])}\ntea ${p2(TEA[0])}`, 1, H, ROLE_TONE.softmax),
  arrow("mlm-in>enc", "mlm-in", "enc", 1),
  arrow("enc>mlm-head", "enc", "mlm-head", 1),
  arrow("mlm-head>out", "mlm-head", "mlm-out", 1),

  // Step 2: next-sentence prediction, from the same forward pass.
  text("nsp-note", X.input, ROW.nsp, 300, "same pair, same pass: is sentence B\nthe real next sentence? (half are)", 2),
  block("nsp-head", "linear", X.head, ROW.nsp, {
    w: 176,
    h: H,
    label: "Linear 768 → 2\n+ softmax",
    sub: "on the [CLS] output",
    step: 2,
  }),
  arrow("enc>nsp-head", "enc", "nsp-head", 2, { via: [[X.enc + 120, ROW.nsp + H / 2]] }),
  text("nsp-out", X.answer, ROW.nsp, 130, `IsNext ${p2(NSP[0])}`, 2, H, ROLE_TONE.softmax),
  arrow("nsp-head>out", "nsp-head", "nsp-out", 2),

  // Step 3: fine-tuning a copy, with a new head.
  block("ft-in", "block", X.input, ROW.ft, {
    w: 300,
    h: H,
    label: "[CLS] tea was great [SEP]",
    sub: "one labelled review",
    step: 3,
  }),
  block("ft-enc", "attention", X.enc, ROW.ft, {
    w: 156,
    h: H,
    label: "Encoder",
    sub: "same start, all updated",
    step: 3,
  }),
  arrow("enc>ft-enc", "enc", "ft-enc", 3, {
    via: [
      [X.enc + 36, ROW.mlm + H + 40],
      [X.enc + 36, ROW.ft - 10],
    ],
    dashed: true,
    label: "copy the weights",
  }),
  block("ft-head", "linear", X.head, ROW.ft, {
    w: 176,
    h: H,
    label: "new Linear 768 → 2\n+ softmax",
    sub: "on the [CLS] output",
    step: 3,
    highlight: true,
  }),
  text("ft-out", X.answer, ROW.ft, 130, `positive ${p2(SENTIMENT[0])}`, 3, H, ROLE_TONE.softmax),
  arrow("ft-in>ft-enc", "ft-in", "ft-enc", 3),
  arrow("ft-enc>ft-head", "ft-enc", "ft-head", 3),
  arrow("ft-head>out", "ft-head", "ft-out", 3),
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "BERT pre-training and fine-tuning",
  width: 900,
  height: 420,
  groups: [
    { id: "pre", title: "Pre-training: both heads at once", tone: ROLE_TONE.block, x: 8, y: 22, w: 884, h: 228 },
    { id: "ft", title: "Fine-tuning: one task", tone: ROLE_TONE.block, x: 8, y: 290, w: 884, h: 112 },
  ],
  shapes,
  steps: [
    { title: "Masked language model: predict the hidden words" },
    { title: "Next sentence prediction: does B follow A?" },
    { title: "Fine-tuning: the same encoder, a new head on [CLS]" },
  ],
};

export default spec;
