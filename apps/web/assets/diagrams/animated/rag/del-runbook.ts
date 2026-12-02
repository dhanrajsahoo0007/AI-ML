import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_QUESTIONS } from "@/components/diagrams/presets/rag-scale";

// The deletion runbook on a clock (page rag-scenario-document-deletion, "Technical mechanics"): six phases with an
// owner and a deadline each, on an axis that is NOT to scale (minutes to weeks).
// Steps: 1 stop serving · 2 confirm the scope · 3 purge derived data · 4 compact · 5 backups expire · 6 verify and
// file the proof, with the GDPR Art. 12(3) one-month reply marked.
//
// Local constants (ILLUSTRATIVE; Brightpost's own targets, not legal deadlines): stop serving within 15 minutes, purge
// within 24 hours, compact within 7 days, nightly database backups kept 35 days (BACKUP_NIGHTS, as in
// del-where-it-lives.ts). The one-month mark is GDPR Art. 12(3): "information on action taken on a request under
// Articles 15 to 22 ... without undue delay and in any event within one month of receipt of the request" (EUR-Lex,
// CELEX 32016R0679, checked 2026-12-02); it applies to erasure requests, not to takedowns or retention.
// Numbers, from the presets: one contract SCALE_CORPUS.sources "contracts" chunksPerDoc 17; system-of-record rows
// 17 chunks + 17 enrichment + 17 × SCALE_QUESTIONS.perChunk 3 = 85; index entries (17 + 51) × SCALE_INDEX.replicas 3
// + 17 × 3 float32 + 17 × 3 postings = 306.
//
// Geometry: phase names (with owner) in a 180-wide column at x 20; six ticks every 124 from x 220; rows 34 tall every
// 50. Values sit inside a bar when it is wide enough, else to its right. Tones (three plus neutral): the deny-list
// teal (filters), stores violet (purge and compaction), checks lime; scope and backups neutral. The stop-serving bar is
// the one highlight. The axis is quiet (no NEW ring), so step 1 announces only the first phase.

const BACKUP_NIGHTS = 35;
const TICKS = ["request", "15 min", "24 h", "7 days", "1 month", `${BACKUP_NIGHTS} days`] as const;

const contract = SCALE_CORPUS.sources.find((s) => s.id === "contracts")!;
const chunks = contract.chunksPerDoc; // 17
const questions = chunks * SCALE_QUESTIONS.perChunk; // 51
const reps = SCALE_INDEX.replicas; // 3
const recordRows = chunks + chunks + questions; // 85
const indexEntries = (chunks + questions) * reps + 2 * chunks * reps; // 306

interface Phase {
  id: string;
  name: string;
  owner: string;
  from: number;
  to: number;
  tone: LayoutTone;
  fill: "pastel" | "soft";
  value: string;
  highlight?: boolean;
}

const PHASES: readonly Phase[] = [
  {
    id: "stop",
    name: "Stop serving",
    owner: "on-call",
    from: 0,
    to: 1,
    tone: RAG_TONE.keyword,
    fill: "pastel",
    value: "deny-list, flush caches",
    highlight: true,
  },
  {
    id: "scope",
    name: "Confirm the scope",
    owner: "legal, privacy",
    from: 0,
    to: 2,
    tone: RAG_TONE.infra,
    fill: "soft",
    value: "ids, copies, delete or redact",
  },
  {
    id: "purge",
    name: "Purge derived data",
    owner: "platform team",
    from: 1,
    to: 2,
    tone: RAG_TONE.store,
    fill: "pastel",
    value: `${recordRows} rows, ${indexEntries} index entries, caches`,
  },
  {
    id: "compact",
    name: "Compact segments",
    owner: "search team",
    from: 2,
    to: 3,
    tone: RAG_TONE.store,
    fill: "soft",
    value: "vacuum, expunge deletes, VACUUM",
  },
  {
    id: "backups",
    name: "Backups expire",
    owner: "platform team",
    from: 2,
    to: 5,
    tone: RAG_TONE.infra,
    fill: "soft",
    value: "beyond use; ledger replayed on restore",
  },
  {
    id: "proof",
    name: "Verify, file proof",
    owner: "privacy owner",
    from: 2,
    to: 5,
    tone: RAG_TONE.rank,
    fill: "pastel",
    value: "canary searches, counts, proof record",
  },
];

const AX = { x: 220, pitch: 124, y: 46 } as const;
const tx = (i: number) => AX.x + i * AX.pitch;
const ROW = { top: AX.y + 36, pitch: 50, h: 34 } as const;
const rowY = (i: number) => ROW.top + i * ROW.pitch;
const textW = (label: string) => Math.round(label.length * 7 + 12);

const axisNote: LayoutShape = {
  id: "axis-note",
  type: "text",
  x: 20,
  y: AX.y - 4,
  w: 150,
  h: 20,
  label: "time (not to scale)",
  tone: RAG_TONE.infra,
  quiet: true,
  step: 1,
};

const ticks: LayoutShape[] = TICKS.flatMap((t, i): LayoutShape[] => [
  {
    id: `t${i}`,
    type: "path",
    x: 0,
    y: 0,
    points: [
      [tx(i), AX.y + 18],
      [tx(i), AX.y + 26],
    ],
    quiet: true,
    step: 1,
  },
  {
    id: `t${i}-l`,
    type: "text",
    x: tx(i) - 35,
    y: AX.y - 4,
    w: 70,
    h: 20,
    label: t,
    tone: RAG_TONE.infra,
    quiet: true,
    step: 1,
  },
]);

const rows: LayoutShape[] = PHASES.flatMap((p, i): LayoutShape[] => {
  const step = i + 1;
  const y = rowY(i);
  const w = tx(p.to) - tx(p.from);
  const inside = w >= textW(p.value) + 8;
  const out: LayoutShape[] = [
    {
      id: `${p.id}-name`,
      type: "text",
      x: 20,
      y,
      w: 180,
      h: ROW.h,
      label: `${p.name}\n(${p.owner})`,
      tone: RAG_TONE.infra,
      step,
    },
    {
      id: `${p.id}-bar`,
      type: "cell",
      x: tx(p.from),
      y,
      w,
      h: ROW.h,
      label: inside ? p.value : undefined,
      tone: p.tone,
      fill: p.fill,
      highlight: p.highlight,
      step,
    },
  ];
  if (!inside) {
    out.push({
      id: `${p.id}-v`,
      type: "text",
      x: tx(p.to) + 8,
      y: y + 7,
      w: textW(p.value),
      h: 20,
      label: p.value,
      tone: RAG_TONE.infra,
      step,
    });
  }
  return out;
});

// The Art. 12(3) reply: a short tick under the last row and a label, so it never crosses a bar's text.
const lastRowEnd = rowY(PHASES.length - 1) + ROW.h;
const reply: LayoutShape[] = [
  {
    id: "reply",
    type: "path",
    x: 0,
    y: 0,
    points: [
      [tx(4), lastRowEnd + 2],
      [tx(4), lastRowEnd + 14],
    ],
    dashed: true,
    tone: RAG_TONE.infra,
    step: 6,
  },
  {
    id: "reply-l",
    type: "text",
    x: tx(4) - 150,
    y: lastRowEnd + 16,
    w: 300,
    h: 20,
    label: "erasure: reply within one month, Art. 12(3)",
    tone: RAG_TONE.infra,
    step: 6,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "The deletion runbook: six phases, each with an owner and a deadline",
  width: 880,
  height: lastRowEnd + 50,
  steps: [
    { title: "Within 15 minutes: stop serving it with the deny-list and flush caches by chunk id" },
    { title: "Within 24 hours: confirm the scope, including copies under other ids" },
    {
      title: `Within 24 hours: purge ${recordRows} rows, ${indexEntries} index entries, caches, memory and eval cases`,
    },
    { title: "Within 7 days: compact the segments that still hold its bytes" },
    { title: `By day ${BACKUP_NIGHTS}: the last backup that holds it expires; restores replay the ledger` },
    { title: "Verify at each stage and file the proof; for erasure, reply within one month" },
  ],
  shapes: [axisNote, ...ticks, ...rows, ...reply],
};

export default spec;
