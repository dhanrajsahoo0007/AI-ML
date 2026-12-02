import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { CORPUS, FRESHNESS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import {
  SCALE_COST,
  SCALE_CORPUS,
  SCALE_FUNNEL,
  SCALE_INDEX,
  SCALE_INGEST,
} from "@/components/diagrams/presets/rag-scale";

// The embedding-model switch as a timeline (page rag-scenario-embedding-model-change, "Technical mechanics"): days and
// GPU-hours per phase at the archive's rates, and the days two indexes run.
//
// Local constants (ILLUSTRATIVE; same phases as emb-switch-decision.ts and emb-switch-bluegreen.ts):
//   evaluate the candidate 5 days · version and create v2 2 days · backfill 2 days · parity 1 day · shadow 7 days ·
//   canary 4 days → cut-over on day 21 · rollback window 14 days → delete v1 on day 35.
//   Backfill on BACKFILL_GPUS = 4 of 8. Change rate for dual writes: the help centre's weekly share (rag.ts FRESHNESS:
//   12 of 1,200 articles = 1%) applied to the archive. Golden set: 1,000 questions.
// Working, from the presets:
// - Side index for the candidate: SCALE_FUNNEL.afterFilter 1,280,000 distractors × 400 tokens = 512M tokens ÷ 50,000
//   tokens a second a GPU = 10,240 GPU-seconds = 2.8 GPU-hours.
// - Backfill: SCALE_INGEST.embedGpuHours 142.2 GPU-hours ÷ 4 GPUs = 35.6 hours, inside the 2 days.
// - Dual writes: 64M × 1% = 640,000 chunks × 400 = 256M tokens a week = 1.4 GPU-hours a week.
// - Parity: exact top 100 for 1,000 golden questions at SCALE_INDEX.exactScanSeconds 26.2 s each = 7.3 hours.
// - Two indexes from the backfill to the deletion: day 7 to day 35 = 28 days × SCALE_COST.indexPerDay 345.6 USD =
//   9,676.8 USD.
//
// Geometry: phase names in a 180-wide column at x 20; a day axis from x 210, 620 wide for 36 days; rows 26 tall every
// 36. Values sit inside a bar when it is wide enough, else to its right. Tones (three plus neutral): GPU work pink
// (embeddings), checks lime, the kept index violet; the two-index band is the one highlight. No external facts.

const DAYS = 36;
const BACKFILL_GPUS = 4;
const GOLDEN = 1_000;
const weeklyShare = FRESHNESS.changedArticles / CORPUS.articles; // 0.01
const gpuHours = (tokens: number) => tokens / SCALE_INGEST.embedTokensPerGpuSecond / 3_600;
const sideIndexGpuHours = gpuHours(SCALE_FUNNEL.afterFilter * CORPUS.chunkTokens); // 2.8
const dualWriteGpuHoursWeek = gpuHours(SCALE_CORPUS.chunks * weeklyShare * CORPUS.chunkTokens); // 1.4
const backfillHours = SCALE_INGEST.embedGpuHours / BACKFILL_GPUS; // 35.6
const parityHours = (GOLDEN * SCALE_INDEX.exactScanSeconds) / 3_600; // 7.3

interface Phase {
  id: string;
  name: string;
  from: number;
  to: number;
  tone: LayoutTone;
  value: string;
  step: number;
}

const PHASES: readonly Phase[] = [
  {
    id: "eval",
    name: "Test the candidate",
    from: 0,
    to: 5,
    tone: RAG_TONE.embedding,
    value: `${sideIndexGpuHours.toFixed(1)} GPU-hours`,
    step: 1,
  },
  { id: "prep", name: "Version, create v2", from: 5, to: 7, tone: RAG_TONE.infra, value: "tags, empty v2", step: 2 },
  {
    id: "dual",
    name: "Dual writes",
    from: 5,
    to: 35,
    tone: RAG_TONE.embedding,
    value: `${dualWriteGpuHoursWeek.toFixed(1)} GPU-hours a week`,
    step: 2,
  },
  {
    id: "backfill",
    name: "Backfill 64M chunks",
    from: 7,
    to: 9,
    tone: RAG_TONE.embedding,
    value: `${SCALE_INGEST.embedGpuHours.toFixed(1)} GPU-hours, ${backfillHours.toFixed(1)} h on ${BACKFILL_GPUS} GPUs`,
    step: 2,
  },
  {
    id: "parity",
    name: "Parity checks",
    from: 9,
    to: 10,
    tone: RAG_TONE.rank,
    value: `exact top 100: ${parityHours.toFixed(1)} h`,
    step: 2,
  },
  { id: "shadow", name: "Shadow reads", from: 10, to: 17, tone: RAG_TONE.rank, value: "7 days", step: 3 },
  { id: "canary", name: "Canary", from: 17, to: 21, tone: RAG_TONE.rank, value: "5% → 25% → 50%", step: 3 },
  {
    id: "rollback",
    name: "Rollback window",
    from: 21,
    to: 35,
    tone: RAG_TONE.store,
    value: "v1 kept, still written",
    step: 4,
  },
];

const AX = { x: 210, w: 620, y: 46 } as const;
const dx = (d: number) => Math.round(AX.x + (AX.w * d) / DAYS);
const ROW = { top: AX.y + 34, pitch: 36, h: 26 } as const;
const rowY = (i: number) => ROW.top + i * ROW.pitch;
const textW = (label: string) => Math.round(label.length * 7 + 12);

const ticks: LayoutShape[] = [0, 7, 14, 21, 28, 35].flatMap((d): LayoutShape[] => [
  {
    id: `t${d}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [dx(d), AX.y + 18],
      [dx(d), AX.y + 26],
    ],
    step: 1,
  },
  {
    id: `t${d}-l`,
    type: "text",
    x: dx(d) - 30,
    y: AX.y - 4,
    w: 60,
    h: 20,
    label: `day ${d}`,
    tone: RAG_TONE.infra,
    step: 1,
  },
]);

const rows: LayoutShape[] = PHASES.flatMap((p, i): LayoutShape[] => {
  const y = rowY(i);
  const w = dx(p.to) - dx(p.from);
  const inside = w >= textW(p.value) + 8;
  const out: LayoutShape[] = [
    {
      id: `${p.id}-name`,
      type: "text",
      x: 20,
      y: y + 3,
      w: 180,
      h: 20,
      label: p.name,
      tone: RAG_TONE.infra,
      step: p.step,
    },
    {
      id: `${p.id}-bar`,
      type: "cell",
      x: dx(p.from),
      y,
      w,
      h: ROW.h,
      label: inside ? p.value : undefined,
      tone: p.tone,
      fill: p.id === "dual" ? "soft" : "pastel",
      step: p.step,
    },
  ];
  if (!inside) {
    out.push({
      id: `${p.id}-v`,
      type: "text",
      x: dx(p.to) + 8,
      y: y + 3,
      w: textW(p.value),
      h: 20,
      label: p.value,
      tone: RAG_TONE.infra,
      step: p.step,
    });
  }
  return out;
});

const lastRowEnd = rowY(PHASES.length - 1) + ROW.h;
// Markers span the rollback row only, so they never cross another row's value text; the last label right-aligns.
const marker = (id: string, day: number, label: string, alignRight = false): LayoutShape[] => [
  {
    id,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [dx(day), rowY(PHASES.length - 1) - 8],
      [dx(day), lastRowEnd + 6],
    ],
    dashed: true,
    tone: RAG_TONE.infra,
    step: 4,
  },
  {
    id: `${id}-l`,
    type: "text",
    x: alignRight ? dx(day) + 10 - 140 : dx(day) - 70,
    y: lastRowEnd + 8,
    w: 140,
    h: 20,
    label,
    tone: RAG_TONE.infra,
    step: 4,
  },
];

const BAND = { from: 7, to: 35, y: lastRowEnd + 40 } as const;
const bandDays = BAND.to - BAND.from; // 28
const bandUsd = bandDays * SCALE_COST.indexPerDay; // 9,676.8
const totalGpuHours = sideIndexGpuHours + SCALE_INGEST.embedGpuHours + dualWriteGpuHoursWeek * ((35 - 5) / 7); // 151.1

const spec: LayoutSpec = {
  kind: "layout",
  title: "The switch in days: 21 to cut-over, 35 to the end, 28 with two indexes",
  width: 860,
  height: BAND.y + 30 + 48,
  steps: [
    { title: `Test the candidate on a side index: 5 days, ${sideIndexGpuHours.toFixed(1)} GPU-hours` },
    { title: `Build v2: dual writes, a ${backfillHours.toFixed(1)}-hour backfill, parity checks` },
    { title: "Prove it on live traffic: 7 days of shadow reads, 4 of canary" },
    { title: "Cut over on day 21, keep v1 for 14 days, delete it on day 35" },
    {
      title: `Two indexes for ${bandDays} days cost ${fmt(Math.round(bandUsd))} USD; the GPUs about ${Math.round(totalGpuHours)} hours`,
    },
  ],
  shapes: [
    ...ticks,
    ...rows,
    ...marker("cutover", 21, "cut-over, day 21"),
    ...marker("delete", 35, "delete v1, day 35", true),
    {
      id: "band-name",
      type: "text",
      x: 20,
      y: BAND.y + 5,
      w: 180,
      h: 20,
      label: "Two indexes running",
      tone: RAG_TONE.infra,
      step: 5,
    },
    {
      id: "band",
      type: "cell",
      x: dx(BAND.from),
      y: BAND.y,
      w: dx(BAND.to) - dx(BAND.from),
      h: 30,
      label: `${bandDays} days × ${SCALE_COST.indexPerDay.toFixed(1)} USD = ${fmt(Math.round(bandUsd))} USD`,
      tone: RAG_TONE.store,
      fill: "pastel",
      highlight: true,
      step: 5,
    },
    {
      id: "total",
      type: "text",
      x: 20,
      y: BAND.y + 40,
      w: 820,
      h: 20,
      label: `GPU work in all: ${totalGpuHours.toFixed(1)} GPU-hours, ${fmt(Math.round(totalGpuHours * SCALE_INGEST.gpuHourUsd))} USD at ${SCALE_INGEST.gpuHourUsd.toFixed(2)} USD a GPU-hour. The second index costs ${Math.round(bandUsd / (totalGpuHours * SCALE_INGEST.gpuHourUsd))} times as much.`,
      tone: RAG_TONE.infra,
      step: 5,
    },
  ],
};

export default spec;
