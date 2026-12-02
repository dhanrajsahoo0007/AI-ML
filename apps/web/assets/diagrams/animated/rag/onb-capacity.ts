import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, chunksFor } from "@/components/diagrams/presets/rag-scale";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";

// Index memory and shards before and after Slack (page rag-scenario-new-data-source, "Technical mechanics").
// Steps: 1 today: 4 shards of 28.0 GB against a 32 GB budget; 2 what Slack adds a replica; 3 Slack inside the main
// index: 4 shards at 97% of the budget, so re-shard to 5; 4 Slack in its own collection: the main index unchanged plus
// one shard on 3 more nodes (the choice, highlighted).
//
// Local constants (ILLUSTRATIVE; candidates for the preset):
// - Indexed Slack threads 3.6M (public channels 2.8M + private channels 0.8M of 4.0M; sized as if every private channel
//   invites the app), shaped like the archive's chat exports: 600 tokens → chunksFor(600) = 2 → 7.2M chunks.
// Working, with SCALE_INDEX bytes per chunk in memory (INT8 1,024 + links 128 + metadata 200 = 1,352 B):
// - Vectors, links and metadata: 7.2M × 1,352 B = 9.73 GB. Keyword postings at the preset's rate (4 B a token, 30%):
//   3.6M × 600 = 2.16B tokens × 1.2 B = 2.59 GB. Slack adds 12.33 GB a replica.
// - One index: 112.09 + 12.33 = 124.41 GB; ceil(124.41 ÷ 32) = 4 shards of 31.1 GB, 97% of the budget. Re-shard to 5:
//   24.9 GB (78%), 5 × 3 = 15 nodes.
// - Own collection: main 4 × 28.0 GB (88%) unchanged; Slack 1 shard of 12.3 GB (39%) × 3 replicas = 3 nodes; 15 nodes.
// - Either way 3 more nodes × PRICES.searchNodeHour 1.20 USD × 24 = 86.4 USD a day.
//
// Geometry: names in a 150-wide column at x 16; shard slots 124 wide (= the 32 GB budget) with 10 gaps from x 180; the
// used part of each shard is a cell drawn to scale inside a dashed budget outline. Tones (three plus neutral): the main
// index violet (stores), Slack blue (its text), the free budget neutral; a shard at 97% red (no headroom left).
// The Slack collection in step 4 is the one highlight. No external facts in this figure.

const THREADS = 4_000_000 * 0.9;
const TOKENS = SCALE_CORPUS.sources.find((s) => s.id === "chat")?.tokens ?? 600;
const chunks = THREADS * chunksFor(TOKENS); // 7.2M
const perChunk = SCALE_INDEX.bytes.int8 + SCALE_INDEX.bytes.links + SCALE_INDEX.bytes.metadata; // 1,352
const vecGB = (chunks * perChunk) / 1e9; // 9.73
const postGB = (THREADS * TOKENS * 4 * 0.3) / 1e9; // 2.59
const slackGB = vecGB + postGB; // 12.33
const budget = SCALE_INDEX.shardBudgetGB; // 32
const oneIndexGB = SCALE_INDEX.memoryGB + slackGB; // 124.41
const oneIndexShards = Math.ceil(oneIndexGB / budget); // 4
const reshard = oneIndexShards + 1; // 5
const extraNodes = SCALE_INDEX.replicas; // 3
const extraPerDay = extraNodes * PRICES.searchNodeHour * 24; // 86.4

const NAME = { x: 16, w: 150 } as const;
const SLOT = { x: 180, w: 124, gap: 10, h: 34 } as const;
const slotX = (i: number) => SLOT.x + i * (SLOT.w + SLOT.gap);
const gb = (v: number) => `${v.toFixed(1)} GB`;
const pct = (v: number) => `${Math.round((v / budget) * 100)}%`;

const text = (id: string, x: number, y: number, w: number, label: string, step: number, quiet = true): LayoutShape => ({
  id,
  type: "text",
  x,
  y,
  w,
  h: 20,
  label,
  tone: RAG_TONE.infra,
  quiet: quiet ? true : undefined,
  step,
});

/** One row of shards: per slot, a cell for what is used and a neutral cell for the free budget, both to scale. */
const shardRow = (
  id: string,
  y: number,
  name: string,
  shards: { gb: number; tone: (typeof RAG_TONE)[keyof typeof RAG_TONE]; label?: string | null; highlight?: boolean }[],
  step: number
): LayoutShape[] => [
  text(`${id}-n`, NAME.x, y + 7, NAME.w, name, step),
  ...shards.flatMap((s, i): LayoutShape[] => {
    const w = Math.round((SLOT.w * s.gb) / budget);
    return [
      {
        id: `${id}-u${i}`,
        type: "cell",
        x: slotX(i),
        y,
        w,
        h: SLOT.h,
        label: s.label === null ? undefined : (s.label ?? `${gb(s.gb)}, ${pct(s.gb)}`),
        tone: s.tone,
        fill: "pastel",
        highlight: s.highlight,
        quiet: i > 0 || !s.highlight ? true : undefined,
        step,
      },
      {
        id: `${id}-f${i}`,
        type: "cell",
        x: slotX(i) + w,
        y,
        w: SLOT.w - w,
        h: SLOT.h,
        tone: RAG_TONE.infra,
        fill: "soft",
        quiet: true,
        step,
      },
    ];
  }),
];

const main = SCALE_INDEX.perShardGB; // 28.0
const y1 = 44;
const y2 = 124;
const y3 = 244;
const y4 = 378;

const today: LayoutShape[] = [
  text(
    "t-title",
    NAME.x,
    y1 - 32,
    820,
    `Today: ${gb(SCALE_INDEX.memoryGB)} a replica ÷ ${budget} GB a shard (grey: free) = ${SCALE_INDEX.shards} shards × ${SCALE_INDEX.replicas} replicas, ${SCALE_INDEX.nodes} nodes`,
    1,
    false
  ),
  ...shardRow(
    "today",
    y1,
    "Main index",
    Array.from({ length: SCALE_INDEX.shards }, () => ({ gb: main, tone: RAG_TONE.store })),
    1
  ),
];

const W_SCALE = 640 / slackGB;
const adds: LayoutShape[] = [
  text(
    "a-title",
    NAME.x,
    y2 - 32,
    820,
    `Slack adds ${(chunks / 1e6).toFixed(1)}M chunks: ${gb(slackGB)} a replica`,
    2,
    false
  ),
  text("a-n", NAME.x, y2 + 7, NAME.w, "Slack, a replica", 2),
  {
    id: "a-vec",
    type: "cell",
    x: SLOT.x,
    y: y2,
    w: Math.round(vecGB * W_SCALE),
    h: SLOT.h,
    label: `${(chunks / 1e6).toFixed(1)}M × ${fmt(perChunk)} B = ${gb(vecGB)}`,
    tone: RAG_TONE.text,
    fill: "pastel",
    quiet: true,
    step: 2,
  },
  {
    id: "a-post",
    type: "cell",
    x: SLOT.x + Math.round(vecGB * W_SCALE),
    y: y2,
    w: Math.round(postGB * W_SCALE),
    h: SLOT.h,
    label: `postings ${gb(postGB)}`,
    tone: RAG_TONE.text,
    fill: "soft",
    quiet: true,
    step: 2,
  },
  text(
    "a-sub",
    SLOT.x,
    y2 + SLOT.h + 6,
    640,
    "INT8 vector, graph links and filter fields a chunk, plus keyword postings",
    2
  ),
];

const oneIdx: LayoutShape[] = [
  text(
    "o-title",
    NAME.x,
    y3 - 32,
    820,
    `In the main index: ${gb(oneIndexGB)} ÷ ${oneIndexShards} shards, no headroom; re-shard to ${reshard}`,
    3,
    false
  ),
  ...shardRow(
    "o4",
    y3,
    `${oneIndexShards} shards`,
    Array.from({ length: oneIndexShards }, () => ({ gb: oneIndexGB / oneIndexShards, tone: RAG_TONE.failure })),
    3
  ),
  ...shardRow(
    "o5",
    y3 + SLOT.h + 10,
    `${reshard} shards, ${reshard * SCALE_INDEX.replicas} nodes`,
    Array.from({ length: reshard }, () => ({ gb: oneIndexGB / reshard, tone: RAG_TONE.store })),
    3
  ),
];

const own: LayoutShape[] = [
  text(
    "s-title",
    NAME.x,
    y4 - 32,
    820,
    `Own collection: main index unchanged, Slack on ${extraNodes} more nodes (+${extraPerDay.toFixed(1)} USD a day)`,
    4,
    false
  ),
  ...shardRow(
    "s-main",
    y4,
    "Main index",
    Array.from({ length: SCALE_INDEX.shards }, () => ({ gb: main, tone: RAG_TONE.store })),
    4
  ),
  ...shardRow(
    "s-slack",
    y4 + SLOT.h + 10,
    "Slack collection",
    [{ gb: slackGB, tone: RAG_TONE.text, label: null, highlight: true }],
    4
  ),
  text(
    "s-note",
    slotX(1),
    y4 + SLOT.h + 17,
    3 * SLOT.w + 2 * SLOT.gap,
    `${gb(slackGB)}, ${pct(slackGB)}; × ${SCALE_INDEX.replicas} replicas: ${SCALE_INDEX.nodes} + ${extraNodes} = ${SCALE_INDEX.nodes + extraNodes} nodes`,
    4
  ),
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Index memory and shards before and after Slack",
  width: 860,
  height: y4 + 2 * SLOT.h + 10 + 18,
  steps: [
    { title: `Today: ${SCALE_INDEX.shards} shards of ${gb(main)}, ${pct(main)} of the ${budget} GB budget` },
    { title: `Slack adds ${gb(slackGB)} a replica` },
    {
      title: `In one index: ${oneIndexShards} shards at ${pct(oneIndexGB / oneIndexShards)}; ${reshard} shards bring it to ${pct(oneIndexGB / reshard)}`,
    },
    { title: `Own collection: one shard at ${pct(slackGB)} on ${extraNodes} more nodes` },
  ],
  shapes: [...today, ...adds, ...oneIdx, ...own],
};

export default spec;
