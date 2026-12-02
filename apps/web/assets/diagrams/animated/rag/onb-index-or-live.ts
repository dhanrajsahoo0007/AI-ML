import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INGEST, SCALE_TRAFFIC, chunksFor } from "@/components/diagrams/presets/rag-scale";
import { CONNECTORS } from "@/components/diagrams/presets/gcase-enterprise";

// Index Slack or search it live? (page rag-scenario-new-data-source, "Core concepts"). Four steps:
// 1 search it all live: Slack questions a minute at peak against Real-time Search's documented limits;
// 2 copy it: the thread backfill at Slack's per-method limits, for an internal app and a distributed one, against the
//   GPU time; 3 the decision per conversation type; 4 the verdict (a hybrid).
//
// Local constants (ILLUSTRATIVE unless a source is named; candidates for the preset):
// - THREADS 4,000,000 (the task's volume; the enterprise case study searches the same number live), split public
//   channels 70% = 2.8M, private channels 20% = 0.8M, DMs and group DMs 10% = 0.4M.
// - A thread is shaped like the archive's chat exports: 600 tokens → chunksFor(600) = 2 chunks.
// - Indexed: public + private channels = 3.6M threads (sized as if every private channel invites the app) → 7.2M chunks.
// - REPLY_SHARE 40% of threads have replies, so need one conversations.replies call each: 3.6M × 40% = 1.44M calls.
//   conversations.history pages of 200 (Slack recommends no more than 200 a page): 3.6M ÷ 200 = 18,000 calls.
// - Rates (Slack, checked 2026-12-02): both methods Tier 3, "50+ per minute", per method per workspace, for internal
//   customer-built apps; commercially distributed non-Marketplace apps 1 a minute and 15 objects (changelog
//   2025-05-29). Replies: 1.44M ÷ 50 = 28,800 min = 20.0 days; at 1 a minute 1.44M min = 1,000 days = 2.7 years.
//   History: 18,000 ÷ 50 = 360 min = 6 hours.
// - Embedding: 7.2M × 400 = 2.88B tokens ÷ SCALE_INGEST 50,000 tokens a GPU-second = 16.0 GPU-hours; 2.0 h on 8 GPUs.
// - Live demand: SCALE_TRAFFIC.retrievalPeakPerSecond 40.51 × 60 = 2,430.6 retrievals a minute × SLACK_SHARE 25% (the
//   case study's share of answers that search Slack) = 607.6 a minute. Real-time Search (assistant.search.context):
//   "10+ requests per minute" for most teams (CONNECTORS.slack.teamFloorPerMinute), "up to 400+" for larger teams.
//   Over by 607.6 − 400 = 207.6. DMs live only for opted-in questions, DM_SHARE 5%: 2,430.6 × 5% = 121.5 a minute.
//
// Geometry: names in a 200-wide column at x 20; bars from x 236, 480 wide at most; values right of the bars. Block 1
// scale: 607.6 calls = 480 wide. Block 2 scale: 20 days = 480 wide. Table: four columns 150 | 200 | 220 | 200 from
// x 20 with 10 gaps. Tones (four plus neutral): live search orange (the question), copying blue (text), the index
// violet, over the limit red. The verdict is the one highlight.

const THREADS = 4_000_000;
const MIX = { pub: 0.7, priv: 0.2, dm: 0.1 } as const;
const TOKENS = SCALE_CORPUS.sources.find((s) => s.id === "chat")?.tokens ?? 600;
const REPLY_SHARE = 0.4;
const PAGE = 200;
const TIER3 = 50;
const TIER1 = 1;
const SLACK_SHARE = 0.25;
const DM_SHARE = 0.05;
const LARGE_TEAM = 400;

const indexedThreads = THREADS * (MIX.pub + MIX.priv); // 3.6M
const chunks = indexedThreads * chunksFor(TOKENS); // 7.2M
const repliesCalls = indexedThreads * REPLY_SHARE; // 1.44M
const repliesDays = repliesCalls / TIER3 / 60 / 24; // 20.0
const repliesDaysTier1 = repliesCalls / TIER1 / 60 / 24; // 1,000
const historyHours = indexedThreads / PAGE / TIER3 / 60; // 6.0
const embedGpuHours = (chunks * 400) / SCALE_INGEST.embedTokensPerGpuSecond / 3_600; // 16.0
const embedHours = embedGpuHours / SCALE_INGEST.gpus; // 2.0
const perMinute = SCALE_TRAFFIC.retrievalPeakPerSecond * 60; // 2,430.6
const demand = perMinute * SLACK_SHARE; // 607.6
const dmDemand = perMinute * DM_SHARE; // 121.5

const NAME = { x: 20, w: 200 } as const;
const BAR = { x: 236, w: 480, h: 28 } as const;
const m = (v: number) => `${v.toFixed(1)}M`;

const text = (id: string, x: number, y: number, w: number, label: string, step: number, h = 20): LayoutShape => ({
  id,
  type: "text",
  x,
  y,
  w,
  h,
  label,
  tone: RAG_TONE.infra,
  // Only the block titles announce a step; names and values stay quiet.
  quiet: id.endsWith("-title") ? undefined : true,
  step,
});
const valueW = (label: string) => Math.round(label.length * 7.4 + 14);

// ── Block 1: search it all live ───────────────────────────────────────────────────────────────
const b1 = 44;
const s1 = BAR.w / demand;
const limitW = Math.round(LARGE_TEAM * s1);
const live: LayoutShape[] = [
  text(
    "l-title",
    NAME.x,
    b1 - 32,
    820,
    "Search it all live: Slack calls a minute at peak, against Real-time Search",
    1
  ),
  text("l-demand-n", NAME.x, b1 + 4, NAME.w, "Slack questions at peak", 1),
  {
    id: "l-demand",
    type: "cell",
    x: BAR.x,
    y: b1,
    w: limitW,
    h: BAR.h,
    label: `${fmt(Math.round(demand))} a minute`,
    tone: RAG_TONE.query,
    fill: "pastel",
    step: 1,
  },
  {
    id: "l-over",
    type: "cell",
    x: BAR.x + limitW,
    y: b1,
    w: BAR.w - limitW,
    h: BAR.h,
    label: `${fmt(Math.round(demand - LARGE_TEAM))} over`,
    tone: RAG_TONE.failure,
    fill: "pastel",
    quiet: true,
    step: 1,
  },
  text("l-large-n", NAME.x, b1 + 40, NAME.w, "Limit, larger teams", 1),
  {
    id: "l-large",
    type: "cell",
    x: BAR.x,
    y: b1 + 36,
    w: limitW,
    h: BAR.h,
    label: `"up to ${LARGE_TEAM}+"`,
    tone: RAG_TONE.infra,
    fill: "soft",
    quiet: true,
    step: 1,
  },
  text("l-most-n", NAME.x, b1 + 76, NAME.w, "Limit, most teams", 1),
  {
    id: "l-most",
    type: "cell",
    x: BAR.x,
    y: b1 + 72,
    w: Math.max(4, Math.round(CONNECTORS.slack.teamFloorPerMinute * s1)),
    h: BAR.h,
    tone: RAG_TONE.infra,
    fill: "soft",
    quiet: true,
    step: 1,
  },
  text(
    "l-most-v",
    BAR.x + 24,
    b1 + 76,
    valueW(`"${CONNECTORS.slack.teamFloorPerMinute}+" a minute`),
    `"${CONNECTORS.slack.teamFloorPerMinute}+" a minute`,
    1
  ),
];

// ── Block 2: copy it ──────────────────────────────────────────────────────────────────────────
const b2 = 198;
const s2 = BAR.w / repliesDays;
const historyLabel = `${fmt(indexedThreads / PAGE)} calls ÷ ${TIER3}: ${historyHours.toFixed(0)} hours`;
const embedLabel = `${embedGpuHours.toFixed(0)} GPU-hours: ${embedHours.toFixed(0)} hours on ${SCALE_INGEST.gpus} GPUs`;
const copy: LayoutShape[] = [
  text("c-title", NAME.x, b2 - 32, 820, `Copy it: ${m(indexedThreads / 1e6)} threads through Slack's thread calls`, 2),
  text("c-int-n", NAME.x, b2 + 4, NAME.w, `Internal app, ${TIER3}+ a min`, 2),
  {
    id: "c-int",
    type: "cell",
    x: BAR.x,
    y: b2,
    w: BAR.w,
    h: BAR.h,
    label: `${(repliesCalls / 1e6).toFixed(2)}M reply calls ÷ ${TIER3} = ${repliesDays.toFixed(0)} days`,
    tone: RAG_TONE.text,
    fill: "pastel",
    step: 2,
  },
  text("c-dist-n", NAME.x, b2 + 40, NAME.w, `Distributed app, ${TIER1} a min`, 2),
  {
    id: "c-dist",
    type: "cell",
    x: BAR.x,
    y: b2 + 36,
    w: BAR.w,
    h: BAR.h,
    label: `off the scale: ${fmt(Math.round(repliesDaysTier1))} days, ${(repliesDaysTier1 / 365).toFixed(1)} years`,
    tone: RAG_TONE.failure,
    fill: "pastel",
    quiet: true,
    step: 2,
  },
  text("c-hist-n", NAME.x, b2 + 76, NAME.w, "History pages of 200", 2),
  {
    id: "c-hist",
    type: "cell",
    x: BAR.x,
    y: b2 + 72,
    w: Math.max(4, Math.round((historyHours / 24) * s2)),
    h: BAR.h,
    tone: RAG_TONE.text,
    fill: "soft",
    quiet: true,
    step: 2,
  },
  text("c-hist-v", BAR.x + 20, b2 + 76, valueW(historyLabel), historyLabel, 2),
  text("c-emb-n", NAME.x, b2 + 112, NAME.w, "Embedding", 2),
  {
    id: "c-emb",
    type: "cell",
    x: BAR.x,
    y: b2 + 108,
    w: Math.max(4, Math.round((embedHours / 24) * s2)),
    h: BAR.h,
    tone: RAG_TONE.text,
    fill: "soft",
    quiet: true,
    step: 2,
  },
  text("c-emb-v", BAR.x + 20, b2 + 112, valueW(embedLabel), embedLabel, 2),
];

// ── Block 3: per conversation type ────────────────────────────────────────────────────────────
const b3 = 392;
const COLS = [
  { x: 20, w: 150 },
  { x: 180, w: 200 },
  { x: 390, w: 220 },
  { x: 620, w: 220 },
] as const;
const HEAD = ["Conversations", "Who may read them", "What our app can read", "Decision"] as const;
const ROW_H = 46;
const ROWS = [
  {
    id: "pub",
    kind: `Public channels\n${m((THREADS * MIX.pub) / 1e6)} threads`,
    who: "every full member;\nguests only if added",
    how: "all, once its bot joins\n(channels:join)",
    decide: "Index",
    tone: RAG_TONE.store,
  },
  {
    id: "priv",
    kind: `Private channels\n${m((THREADS * MIX.priv) / 1e6)} threads`,
    who: "the channel's members",
    how: "channels the bot\nis invited to",
    decide: "Index if invited,\nelse search live",
    tone: RAG_TONE.store,
  },
  {
    id: "dm",
    kind: `DMs, group DMs\n${m((THREADS * MIX.dm) / 1e6)} threads`,
    who: "the people in them",
    how: "only with each\nuser's own token",
    decide: `Search live as the user,\n${fmt(Math.round(dmDemand))} a minute`,
    tone: RAG_TONE.query,
  },
  {
    id: "ext",
    kind: "Shared with\nanother company",
    who: "two organisations",
    how: "their messages follow\ntheir retention",
    decide: "Leave out at launch",
    tone: RAG_TONE.infra,
  },
] as const;
const table: LayoutShape[] = [
  ...HEAD.map((h, c): LayoutShape => ({
    id: `t-head-${c}`,
    type: "text",
    x: COLS[c].x,
    y: b3 - 28,
    w: COLS[c].w,
    h: 20,
    label: h,
    tone: RAG_TONE.infra,
    quiet: c > 0 ? true : undefined,
    step: 3,
  })),
  ...ROWS.flatMap((r, i): LayoutShape[] => {
    const y = b3 + i * (ROW_H + 6);
    const cells = [r.kind, r.who, r.how] as const;
    return [
      ...cells.map((label, c): LayoutShape => ({
        id: `t-${r.id}-${c}`,
        type: "box",
        x: COLS[c].x,
        y,
        w: COLS[c].w,
        h: ROW_H,
        label,
        tone: RAG_TONE.infra,
        quiet: true,
        step: 3,
      })),
      {
        id: `t-${r.id}-d`,
        type: "cell",
        x: COLS[3].x,
        y,
        w: COLS[3].w,
        h: ROW_H,
        label: r.decide,
        tone: r.tone,
        fill: r.tone === RAG_TONE.infra ? "soft" : "pastel",
        quiet: i > 0 ? true : undefined,
        step: 3,
      },
    ];
  }),
];

// ── Block 4: the verdict ──────────────────────────────────────────────────────────────────────
const b4 = b3 + ROWS.length * (ROW_H + 6) + 12;
const verdict: LayoutShape = {
  id: "verdict",
  type: "box",
  x: 20,
  y: b4,
  w: 820,
  h: 46,
  label: `A hybrid: index ${m(indexedThreads / 1e6)} threads (${m(chunks / 1e6)} chunks); search DMs live\nwhen a question asks for them; shared channels stay out`,
  tone: RAG_TONE.store,
  fill: "pastel",
  highlight: true,
  step: 4,
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "Index Slack or search it live?",
  width: 860,
  height: b4 + 46 + 16,
  steps: [
    {
      title: `Live only: ${fmt(Math.round(demand))} Slack calls a minute at peak; the documented ceiling is ${LARGE_TEAM}+`,
    },
    {
      title: `Copy it: ${repliesDays.toFixed(0)} days of thread calls for an internal app, ${(repliesDaysTier1 / 365).toFixed(1)} years for a distributed one`,
    },
    { title: "Decide per conversation type: what the app can read decides what can be copied" },
    { title: `The verdict: a hybrid, ${m(chunks / 1e6)} chunks indexed, DMs live` },
  ],
  shapes: [...live, ...copy, ...table, verdict],
};

export default spec;
