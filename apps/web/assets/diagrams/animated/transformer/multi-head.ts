import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { ROLE_TONE, block, vector } from "@/components/diagrams/presets/transformer";

// Multi-head attention as "split, attend, rejoin" for one token, "love", read left to right in four steps: the
// 512-wide vector is projected into a query, a key and a value, each drawn as a bar of eight 64-wide slices; head i
// attends with slice i of all three; the eight 64-wide head outputs are laid end to end and W_O mixes them back to
// 512. The composition and labels are ours; the facts follow Vaswani et al. (2017, arXiv 1706.03762 v7), cited in
// the page text:
// - §3.2.2: MultiHead(Q, K, V) = Concat(head_1, …, head_h) W^O, head_i = Attention(Q W_i^Q, K W_i^K, V W_i^V).
// - §3.2.2: h = 8 heads; d_k = d_v = d_model / h = 512 / 8 = 64. Head i's projections map 512 → 64; side by side
//   the eight make one 512 × 512 matrix, which is how the bars are drawn (W_Q is the eight W_i^Q together).
// - §3.2.2: W^O is (h · d_v) × d_model = 512 × 512.
// - Weights per attention layer (no biases), whatever h is: 4 × 512 × 512 = 1,048,576.

const HEADS = 8;
const SLICE = 22; // one 64-wide slice of a bar
const BAR_X = 270;
const ROWS: { id: "q" | "k" | "v"; label: string; tone: LayoutTone; y: number }[] = [
  { id: "q", label: "query", tone: ROLE_TONE.query, y: 84 },
  { id: "k", label: "key", tone: ROLE_TONE.key, y: 194 },
  { id: "v", label: "value", tone: ROLE_TONE.value, y: 304 },
];
const HEAD_X = 520;
const HEAD_Y = 56;
const HEAD_GAP = 37;
const JOIN_X = 680;

const text = (id: string, x: number, y: number, w: number, label: string, step: number, h = 20, tone?: LayoutTone) =>
  ({ id, type: "text", x, y, w, h, label, tone: tone ?? ROLE_TONE.masked, step }) as LayoutShape;
const slices = (id: string, x: number, y: number, tone: LayoutTone, step: number) =>
  vector(id, x, y, HEADS, tone, {
    cell: SLICE,
    step,
    labels: Array.from({ length: HEADS }, (_, i) => String(i + 1)),
  });

const shapes: LayoutShape[] = [
  // Step 1: one token's vector is projected three ways.
  block("x", "embedding", 20, 179, { w: 96, h: 60, label: '"love"', sub: "512 wide", step: 1 }),
  ...ROWS.flatMap((r): LayoutShape[] => [
    block(`w-${r.id}`, "linear", 150, r.y - 15, {
      w: 92,
      h: 50,
      label: `W_${r.id.toUpperCase()}`,
      sub: "512 → 512",
      step: 1,
    }),
    { id: `x>w-${r.id}`, type: "arrow", x: 0, y: 0, from: "x", to: `w-${r.id}`, step: 1 },
    text(`${r.id}-label`, BAR_X, r.y - 26, HEADS * SLICE, `${r.label}, 8 slices of 64`, 1, 20, r.tone),
    ...slices(r.id, BAR_X, r.y, r.tone, 1),
    { id: `w-${r.id}>${r.id}`, type: "arrow", x: 246, y: r.y + SLICE / 2, w: BAR_X - 250, h: 0, step: 1 },
  ]),

  // Step 2: head i attends with slice i of the query, key and value.
  ...Array.from({ length: HEADS }, (_, i) =>
    block(`head-${i + 1}`, "attention", HEAD_X, HEAD_Y + i * HEAD_GAP, {
      w: 110,
      h: 30,
      label: `head ${i + 1}: 64 → 64`,
      step: 2,
    })
  ),
  ...ROWS.map((r): LayoutShape => ({
    id: `${r.id}>heads`,
    type: "arrow",
    x: BAR_X + HEADS * SLICE + 6,
    y: r.y + SLICE / 2,
    w: HEAD_X - (BAR_X + HEADS * SLICE) - 14,
    h: 0,
    step: 2,
  })),
  text("split-note", BAR_X - 20, 354, 230, "head 1 takes slice 1 of each bar,\nhead 2 slice 2, and so on", 2, 40),

  // Step 3: the eight head outputs, end to end.
  text("join-label", JOIN_X - 10, 102, HEADS * SLICE + 20, "joined: 8 × 64 = 512", 3, 20, ROLE_TONE.concat),
  ...slices("join", JOIN_X, 128, ROLE_TONE.attention, 3),
  { id: "heads>join", type: "arrow", x: HEAD_X + 116, y: 139, w: JOIN_X - HEAD_X - 122, h: 0, step: 3 },

  // Step 4: W_O mixes the slices into one 512-wide output.
  block("w-o", "linear", JOIN_X + 42, 196, { w: 92, h: 50, label: "W_O", sub: "512 → 512", step: 4 }),
  { id: "join>w-o", type: "arrow", x: JOIN_X + 88, y: 154, w: 0, h: 38, step: 4 },
  block("out", "attention", JOIN_X + 22, 290, { w: 132, h: 50, label: "output", sub: "512 wide, mixed", step: 4 }),
  { id: "w-o>out", type: "arrow", x: 0, y: 0, from: "w-o", to: "out", step: 4 },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Multi-head attention",
  width: 880,
  height: 410,
  groups: [{ id: "heads", title: "8 heads", tone: ROLE_TONE.attention, x: HEAD_X - 12, y: 20, w: 134, h: 340 }],
  shapes,
  steps: [
    { title: "Project the token three ways" },
    { title: "Each head takes one slice" },
    { title: "Lay the head outputs end to end" },
    { title: "W_O mixes them back to 512" },
  ],
};

export default spec;
