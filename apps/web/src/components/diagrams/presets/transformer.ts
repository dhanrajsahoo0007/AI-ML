// Shared building blocks for the Transformer figures in assets/diagrams/animated/transformer/. Pure functions that
// return layout shapes, so every figure keeps one colour legend and one set of proportions. Specs import from here
// and never hard-code a tone for a component.
//
// The encoder-decoder overview is our own two-lane layout (LANES below): the encoder reads left to right on the top
// lane, the decoder on the lane under it, and the output head runs back along the bottom. The hero spec
// (transformer/architecture) draws it at full size with labels, and laneMap() draws the same boxes small as a
// locator next to a zoomed panel.

import type { LayoutShape, LayoutTone } from "../types";

type Point = [number, number];

/** The fixed colour legend: a component keeps its tone in every Transformer diagram. */
export const ROLE_TONE = {
  // Components
  embedding: "pink",
  position: "neutral",
  attention: "orange",
  ffn: "blue",
  norm: "lime",
  linear: "violet",
  softmax: "green",
  block: "neutral",
  // Inside attention
  matmul: "violet",
  scale: "lime",
  mask: "pink",
  concat: "lime",
  // Data
  query: "blue",
  key: "teal",
  value: "violet",
  score: "orange",
  weight: "green",
  masked: "neutral",
  blocked: "red",
} as const satisfies Record<string, LayoutTone>;

type Role = keyof typeof ROLE_TONE;

/** Default block labels; "\n" breaks a line. */
const ROLE_LABEL: Partial<Record<Role, string>> = {
  embedding: "Embedding",
  attention: "Multi-Head\nAttention",
  ffn: "Feed\nForward",
  norm: "Add & Norm",
  linear: "Linear",
  softmax: "Softmax",
};

const BLOCK_W = 150;
const BLOCK_H = 44;
/** Height of a one-line block (Add & Norm, Linear, Softmax). */
const THIN_H = 30;

interface ShapeOpts {
  step?: number;
  highlight?: boolean;
}

/** A pastel block for a component, top-left at (x, y). */
export function block(
  id: string,
  role: Role,
  x: number,
  y: number,
  opts: ShapeOpts & { w?: number; h?: number; label?: string; sub?: string } = {}
): LayoutShape {
  return {
    id,
    type: "box",
    x,
    y,
    w: opts.w ?? BLOCK_W,
    h: opts.h ?? BLOCK_H,
    label: opts.label ?? ROLE_LABEL[role] ?? role,
    sub: opts.sub,
    tone: ROLE_TONE[role],
    fill: "pastel",
    step: opts.step,
    highlight: opts.highlight,
  };
}

/**
 * A vector drawn as `n` touching cells from (x, y), left to right (or top to bottom with `vertical`). Ids are
 * `<id>-0` … `<id>-<n-1>`. `values` (0–1) shade the cells; `labels` write in them. Cells are `quiet`.
 */
export function vector(
  id: string,
  x: number,
  y: number,
  n: number,
  tone: LayoutTone,
  opts: ShapeOpts & { cell?: number; vertical?: boolean; values?: number[]; labels?: string[] } = {}
): LayoutShape[] {
  const size = opts.cell ?? 14;
  return Array.from({ length: n }, (_, i) => ({
    id: `${id}-${i}`,
    type: "cell" as const,
    x: opts.vertical ? x : x + i * size,
    y: opts.vertical ? y + i * size : y,
    w: size,
    h: size,
    tone,
    fill: opts.values ? undefined : ("pastel" as const),
    weight: opts.values?.[i],
    label: opts.labels?.[i],
    step: opts.step,
    quiet: true,
    highlight: opts.highlight,
  }));
}

/**
 * A matrix of touching cells with its top-left at (x, y); `values[r][c]` (0–1) becomes each cell's weight. Ids are
 * `<id>-<r>-<c>`. Cells and labels are `quiet` (no NEW ring each in a stepper; label the step with one other shape).
 * Optional row labels sit to the left, column labels above, each as text shapes; `showValues` writes
 * every value in its cell with `digits` decimals.
 */
export function matrix(
  id: string,
  x: number,
  y: number,
  values: number[][],
  tone: LayoutTone,
  opts: ShapeOpts & {
    cell?: number;
    rowLabels?: string[];
    colLabels?: string[];
    showValues?: boolean;
    digits?: number;
    labelTone?: LayoutTone;
  } = {}
): LayoutShape[] {
  const size = opts.cell ?? 28;
  const out: LayoutShape[] = [];
  values.forEach((row, r) =>
    row.forEach((v, c) =>
      out.push({
        id: `${id}-${r}-${c}`,
        type: "cell",
        x: x + c * size,
        y: y + r * size,
        w: size,
        h: size,
        tone,
        weight: Math.min(1, Math.max(0, v)),
        label: opts.showValues ? v.toFixed(opts.digits ?? 2).replace(/^0\./, ".") : undefined,
        step: opts.step,
        quiet: true,
      })
    )
  );
  const labelTone = opts.labelTone ?? "neutral";
  opts.rowLabels?.forEach((label, r) =>
    out.push({
      id: `${id}-row-${r}`,
      type: "text",
      x: x - 64,
      y: y + r * size,
      w: 60,
      h: size,
      label,
      tone: labelTone,
      step: opts.step,
      quiet: true,
    })
  );
  opts.colLabels?.forEach((label, c) =>
    out.push({
      id: `${id}-col-${c}`,
      type: "text",
      x: x + c * size,
      y: y - 22,
      w: size,
      h: 20,
      label,
      tone: labelTone,
      step: opts.step,
      quiet: true,
    })
  );
  return out;
}

/**
 * A residual (skip) connection: from a point on the main line, out sideways to x = `outX`, along to the target's
 * middle, and into its side with an arrowhead. `outX` is left of the target for the encoder, right for the decoder.
 */
export function residual(
  id: string,
  from: Point,
  to: LayoutShape,
  outX: number,
  opts: { step?: number; tone?: LayoutTone } = {}
): LayoutShape {
  // A circle's y is already its centre; boxes are anchored at the top.
  const midY = to.type === "circle" ? to.y : to.y + (to.h ?? BLOCK_H) / 2;
  return {
    id,
    type: "arrow",
    x: from[0],
    y: from[1],
    to: to.id,
    via: [
      [outX, from[1]],
      [outX, midY],
    ],
    tone: opts.tone ?? "neutral",
    step: opts.step,
  };
}

// ── The two-lane overview ─────────────────────────────────────────────────────────────────────────────────────

/** Canvas, lane rows and the shared box size of the overview (transformer/architecture). */
export const LANES = {
  width: 1000,
  height: 470,
  boxW: 96,
  boxH: 50,
  /** Top edge of the boxes in each lane. */
  encY: 74,
  decY: 254,
  outY: 392,
  /** y of the residual skips, under each lane's boxes. */
  encSkipY: 136,
  decSkipY: 316,
} as const;

/** Identifier of each box of the overview. */
type LanePart =
  | "enc-emb"
  | "enc-pos"
  | "enc-attn"
  | "enc-norm1"
  | "enc-ffn"
  | "enc-norm2"
  | "memory"
  | "dec-emb"
  | "dec-pos"
  | "dec-attn"
  | "dec-norm1"
  | "dec-xattn"
  | "dec-norm2"
  | "dec-ffn"
  | "dec-norm3"
  | "linear"
  | "softmax";

interface LaneBox {
  id: LanePart;
  role: Role;
  x: number;
  y: number;
  w?: number;
  label: string;
  sub?: string;
}

/** Left edge of the n-th box in a lane (0 = the embedding). */
const col = (n: number) => 120 + n * 106;

/** Every box, lane by lane, in reading order. */
const LANE_BOXES: LaneBox[] = [
  { id: "enc-emb", role: "embedding", x: col(0), y: LANES.encY, label: "Embedding" },
  { id: "enc-pos", role: "position", x: col(1), y: LANES.encY, label: "+ position" },
  { id: "enc-attn", role: "attention", x: col(2), y: LANES.encY, label: "Self-\nattention" },
  { id: "enc-norm1", role: "norm", x: col(3), y: LANES.encY, label: "Add & Norm" },
  { id: "enc-ffn", role: "ffn", x: col(4), y: LANES.encY, label: "Feed-\nforward" },
  { id: "enc-norm2", role: "norm", x: col(5), y: LANES.encY, label: "Add & Norm" },
  {
    id: "memory",
    role: "block",
    x: col(6) + 20,
    y: LANES.encY,
    w: 124,
    label: "Encoder output",
    sub: "one vector a token",
  },
  { id: "dec-emb", role: "embedding", x: col(0), y: LANES.decY, label: "Embedding" },
  { id: "dec-pos", role: "position", x: col(1), y: LANES.decY, label: "+ position" },
  { id: "dec-attn", role: "attention", x: col(2), y: LANES.decY, label: "Masked self-\nattention" },
  { id: "dec-norm1", role: "norm", x: col(3), y: LANES.decY, label: "Add & Norm" },
  { id: "dec-xattn", role: "attention", x: col(4), y: LANES.decY, label: "Cross-\nattention" },
  { id: "dec-norm2", role: "norm", x: col(5), y: LANES.decY, label: "Add & Norm" },
  { id: "dec-ffn", role: "ffn", x: col(6), y: LANES.decY, label: "Feed-\nforward" },
  { id: "dec-norm3", role: "norm", x: col(7), y: LANES.decY, label: "Add & Norm" },
  { id: "linear", role: "linear", x: col(7), y: LANES.outY, label: "Linear" },
  { id: "softmax", role: "softmax", x: col(6), y: LANES.outY, label: "Softmax" },
];

const laneBox = (id: LanePart) => LANE_BOXES.find((b) => b.id === id)!;
const boxRight = (id: LanePart) => laneBox(id).x + (laneBox(id).w ?? LANES.boxW);
const boxCentreX = (id: LanePart) => laneBox(id).x + (laneBox(id).w ?? LANES.boxW) / 2;
const boxMiddleY = (id: LanePart) => laneBox(id).y + LANES.boxH / 2;

/** Each lane's repeated layer, drawn as a dotted frame. */
const LANE_GROUPS = {
  encoder: { x: col(2) - 12, y: LANES.encY - 40, right: boxRight("enc-norm2") + 12, bottom: LANES.encSkipY + 14 },
  decoder: { x: col(2) - 12, y: LANES.decY - 40, right: boxRight("dec-norm3") + 12, bottom: LANES.decSkipY + 14 },
} as const;

/**
 * The overview: every box, the arrows along each lane, a residual skip under each sub-layer, the encoder output
 * dropping into the decoder's cross-attention, the output head running back along the bottom lane, and the two
 * repeated-layer frames. Step numbers come from `steps` (by shape id; default 1). Input and output text is left to
 * the spec.
 */
export function laneShapes(steps: Partial<Record<string, number>> = {}) {
  const at = (s: LayoutShape): LayoutShape => (steps[s.id] ? { ...s, step: steps[s.id] } : s);
  const boxes = LANE_BOXES.map((b) =>
    block(b.id, b.role, b.x, b.y, { w: b.w ?? LANES.boxW, h: LANES.boxH, label: b.label, sub: b.sub })
  );
  const arrow = (from: LanePart, to: LanePart, label?: string): LayoutShape => ({
    id: `${from}>${to}`,
    type: "arrow",
    x: 0,
    y: 0,
    from,
    to,
    label,
  });
  /**
   * A residual skip: it leaves the main line just before `sub` (the sub-layer), runs under the lane and comes up into
   * the left part of `norm`, where the input is added back to the sub-layer's output.
   */
  const skip = (id: string, sub: LanePart, norm: LanePart, skipY: number): LayoutShape => {
    const x0 = laneBox(sub).x - 5;
    const x1 = laneBox(norm).x + 26;
    return {
      id,
      type: "arrow",
      x: x0,
      y: boxMiddleY(sub),
      w: x1 - x0,
      h: laneBox(norm).y + LANES.boxH + 2 - boxMiddleY(sub),
      via: [
        [x0, skipY],
        [x1, skipY],
      ],
      tone: "neutral",
      dashed: true,
    };
  };
  const shapes: LayoutShape[] = [
    ...boxes,
    arrow("enc-emb", "enc-pos"),
    arrow("enc-pos", "enc-attn"),
    arrow("enc-attn", "enc-norm1"),
    arrow("enc-norm1", "enc-ffn"),
    arrow("enc-ffn", "enc-norm2"),
    arrow("enc-norm2", "memory"),
    skip("enc-skip1", "enc-attn", "enc-norm1", LANES.encSkipY),
    skip("enc-skip2", "enc-ffn", "enc-norm2", LANES.encSkipY),
    arrow("dec-emb", "dec-pos"),
    arrow("dec-pos", "dec-attn"),
    arrow("dec-attn", "dec-norm1"),
    arrow("dec-norm1", "dec-xattn"),
    arrow("dec-xattn", "dec-norm2"),
    arrow("dec-norm2", "dec-ffn"),
    arrow("dec-ffn", "dec-norm3"),
    skip("dec-skip1", "dec-attn", "dec-norm1", LANES.decSkipY),
    skip("dec-skip2", "dec-xattn", "dec-norm2", LANES.decSkipY),
    skip("dec-skip3", "dec-ffn", "dec-norm3", LANES.decSkipY),
    // The encoder output is read by the cross-attention of every decoder layer, as its keys and values.
    {
      id: "memory>dec-xattn",
      type: "arrow",
      x: boxCentreX("memory"),
      y: LANES.encY + LANES.boxH,
      to: "dec-xattn",
      via: [
        [boxCentreX("memory"), 190],
        [boxCentreX("dec-xattn"), 190],
      ],
      label: "keys and values",
    },
    // The last decoder layer's output turns down into the head, which runs back to the left.
    arrow("dec-norm3", "linear"),
    arrow("linear", "softmax"),
  ];
  const g = LANE_GROUPS;
  const groups = [
    {
      id: "encoder",
      title: "Encoder layer, × 6",
      tone: ROLE_TONE.block,
      x: g.encoder.x,
      y: g.encoder.y,
      w: g.encoder.right - g.encoder.x,
      h: g.encoder.bottom - g.encoder.y,
    },
    {
      id: "decoder",
      title: "Decoder layer, × 6",
      tone: ROLE_TONE.block,
      x: g.decoder.x,
      y: g.decoder.y,
      w: g.decoder.right - g.decoder.x,
      h: g.decoder.bottom - g.decoder.y,
    },
  ];
  return { shapes: shapes.map(at), groups };
}

/** Left edge, right edge and vertical middle of an overview box, for specs that place text beside it. */
export const laneBoxEdges = (id: LanePart) => ({ left: laneBox(id).x, right: boxRight(id), middle: boxMiddleY(id) });

/**
 * A small, unlabelled copy of the two-lane overview with its top-left at (x, y) and the given width: the "you are
 * here" locator next to a zoomed panel. The parts in `ring` are drawn solid with a pulsing ring.
 */
export function laneMap(
  id: string,
  x: number,
  y: number,
  opts: { width?: number; ring?: LanePart[]; step?: number } = {}
): LayoutShape[] {
  // Crop to the boxes: from the embeddings to the right-most box, the top of the encoder lane to the head.
  const cropX = col(0);
  const cropY = LANES.encY;
  const right = Math.max(...LANE_BOXES.map((b) => b.x + (b.w ?? LANES.boxW)));
  const s = (opts.width ?? 150) / (right - cropX);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const px = (v: number) => r1(x + (v - cropX) * s);
  const py = (v: number) => r1(y + (v - cropY) * s);
  const line = (name: string, points: Point[]): LayoutShape => ({
    id: `${id}-${name}`,
    type: "path",
    x: 0,
    y: 0,
    points: points.map(([a, b]) => [px(a), py(b)]),
    step: opts.step,
  });
  const ring = new Set(opts.ring ?? []);
  return [
    line("enc-line", [
      [boxCentreX("enc-emb"), boxMiddleY("enc-emb")],
      [boxCentreX("memory"), boxMiddleY("memory")],
    ]),
    line("dec-line", [
      [boxCentreX("dec-emb"), boxMiddleY("dec-emb")],
      [boxCentreX("dec-norm3"), boxMiddleY("dec-norm3")],
      [boxCentreX("linear"), boxMiddleY("linear")],
      [boxCentreX("softmax"), boxMiddleY("softmax")],
    ]),
    line("memory-line", [
      [boxCentreX("memory"), boxMiddleY("memory")],
      [boxCentreX("memory"), 190],
      [boxCentreX("dec-xattn"), 190],
      [boxCentreX("dec-xattn"), boxMiddleY("dec-xattn")],
    ]),
    ...LANE_BOXES.map((b): LayoutShape => ({
      id: `${id}-${b.id}`,
      type: "box",
      x: px(b.x),
      y: py(b.y),
      w: r1((b.w ?? LANES.boxW) * s),
      h: r1(LANES.boxH * s),
      tone: ROLE_TONE[b.role],
      fill: "pastel",
      highlight: ring.has(b.id) || undefined,
      step: opts.step,
    })),
  ];
}
