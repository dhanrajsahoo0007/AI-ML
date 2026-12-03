import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { LANES, laneShapes } from "@/components/diagrams/presets/transformer";

// The encoder-decoder Transformer as our own two-lane overview, read left to right and built in ten steps on one
// translation: English "I love tea" → German "Ich liebe Tee". The top lane is the encoder, the lane under it the
// decoder, and the output head runs back along the bottom. The decoder has produced "<s> Ich liebe" so far (the
// target shifted right by one start token) and predicts "Tee" next. The design, order and labels are ours; the
// facts follow the paper (Vaswani et al., 2017, arXiv 1706.03762 v7), cited in the page text:
// - §3.1: N = 6 identical layers in the encoder and in the decoder; every sub-layer is wrapped as
//   LayerNorm(x + Sublayer(x)) (Post-LN): the dashed skips carry x to "Add & Norm".
// - §3.1, §3.2.3: the decoder's first attention is masked so position i only sees positions up to i; its second
//   attention takes queries from the decoder and keys and values from the encoder output, in every decoder layer.
// - §3.4: a linear layer and a softmax turn the decoder output into next-token probabilities.
// - §3.5: positional encodings are added to the input and output embeddings before the first layer.

/** Step in which each part appears (by shape id). Anything not listed is step 1. */
const STEP: Record<string, number> = {
  "enc-pos": 2,
  "enc-emb>enc-pos": 2,
  "enc-attn": 3,
  "enc-pos>enc-attn": 3,
  "enc-norm1": 4,
  "enc-attn>enc-norm1": 4,
  "enc-skip1": 4,
  "enc-ffn": 5,
  "enc-norm2": 5,
  "enc-norm1>enc-ffn": 5,
  "enc-ffn>enc-norm2": 5,
  "enc-skip2": 5,
  memory: 5,
  "enc-norm2>memory": 5,
  "dec-in": 6,
  "dec-in>emb": 6,
  "dec-emb": 6,
  "dec-pos": 6,
  "dec-emb>dec-pos": 6,
  "dec-attn": 7,
  "dec-norm1": 7,
  "dec-pos>dec-attn": 7,
  "dec-attn>dec-norm1": 7,
  "dec-skip1": 7,
  "dec-xattn": 8,
  "dec-norm2": 8,
  "dec-norm1>dec-xattn": 8,
  "dec-xattn>dec-norm2": 8,
  "dec-skip2": 8,
  "memory>dec-xattn": 8,
  "dec-ffn": 9,
  "dec-norm3": 9,
  "dec-norm2>dec-ffn": 9,
  "dec-ffn>dec-norm3": 9,
  "dec-skip3": 9,
  linear: 10,
  softmax: 10,
  "dec-norm3>linear": 10,
  "linear>softmax": 10,
  out: 10,
  "softmax>out": 10,
};

const lanes = laneShapes(STEP);

const text = (id: string, x: number, y: number, w: number, label: string, h = 50): LayoutShape => ({
  id,
  type: "text",
  x,
  y,
  w,
  h,
  label,
  tone: "neutral",
  step: STEP[id] ?? 1,
});

const notes: LayoutShape[] = [
  text("enc-in", 8, LANES.encY, 100, 'English\n"I love tea"'),
  { id: "enc-in>emb", type: "arrow", x: 0, y: 0, from: "enc-in", to: "enc-emb" },
  text("dec-in", 8, LANES.decY, 100, 'German so far\n"<s> Ich liebe"'),
  { id: "dec-in>emb", type: "arrow", x: 0, y: 0, from: "dec-in", to: "dec-emb", step: 6 },
  text("out", 560, LANES.outY, 180, 'next token\n"Tee", p = 0.62'),
  { id: "softmax>out", type: "arrow", x: 0, y: 0, from: "softmax", to: "out", step: 10 },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "The Transformer, encoder and decoder",
  width: LANES.width,
  height: LANES.height,
  groups: lanes.groups,
  shapes: [...lanes.shapes, ...notes],
  steps: [
    { title: "Source tokens become vectors" },
    { title: "Position is added" },
    { title: "Every source token looks at every other one" },
    { title: "Add the input back and normalise" },
    { title: "Each token is refined on its own; the layer repeats 6 times" },
    { title: "The target so far, shifted right, is embedded" },
    { title: "Masked attention: no looking ahead" },
    { title: "Cross-attention reads the encoder output" },
    { title: "Feed-forward, then the layer repeats 6 times" },
    { title: "Linear and softmax give next-token probabilities" },
  ],
};

export default spec;
