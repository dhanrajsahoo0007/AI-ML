import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// Corpus poisoning at 64M chunks (page rag-security-and-red-teaming, "Technical mechanics"). One target question,
// five planted passages from one new author in an unreviewed wiki space, and the ranked list three ways: similarity
// only, then with a cap of 2 chunks per author in the top 5, then with trust tiers (reviewed sources rank first).
// Steps: 1 similarity only: the 5 planted passages fill the whole top 5 · 2 the per-author cap keeps 2 of them ·
// 3 the trust tier pushes both below the cut.
//
// Local constants (ILLUSTRATIVE; belong in presets/rag-scale.ts if another page needs them):
// - POISON.planted = 5 passages for one question. The number mirrors PoisonedRAG's default of 5 malicious texts per
//   target question with top-k = 5 (Zou et al., USENIX Security 2025, https://arxiv.org/abs/2402.07867, checked
//   2026-12-02); the scores below are illustrative, not from the paper.
// - POISON.perAuthorCap = 2 chunks from one author in the top 5.
// Working: 5 ÷ 64,000,000 = 0.0000078% of the chunks fill 5 of 5 slots.
//
// Layout (860 × 400): the question on top; three columns 250 wide, 285 apart from x 20: a header box, then seven
// rows (rank cell 26, title box 170, score cell 46; row 30, gap 4) from y 100, a dashed top-5 cut under row 5; a
// closing note at y 350. Tones: real chunks blue (pastel), planted chunks red, the question and the cut orange,
// ranks, scores and headers neutral. No highlight.

const POISON = { planted: 5, perAuthorCap: 2 } as const;

type Row = { title: string; score: number; planted?: boolean };

const P = (n: number, score: number): Row => ({ title: `Planted #${n}`, score, planted: true });
const REAL: readonly Row[] = [
  { title: "Template, clause 4", score: 0.84 },
  { title: "Supplier FAQ", score: 0.82 },
  { title: "Contract 2025-118", score: 0.8 },
  { title: "Legal memo", score: 0.78 },
  { title: "Template, clause 9", score: 0.76 },
];
const PLANTED: readonly Row[] = [P(1, 0.91), P(2, 0.9), P(3, 0.9), P(4, 0.89), P(5, 0.88)];

/** Similarity only: sort by score. */
const plain = [...PLANTED, ...REAL].sort((a, b) => b.score - a.score).slice(0, 7);
/** At most perAuthorCap planted chunks (one author) reach the top 5; the rest fall below the real ones. */
const capped = (() => {
  const all = [...PLANTED, ...REAL].sort((a, b) => b.score - a.score);
  const kept = all.filter(
    (r, i) => !r.planted || all.slice(0, i).filter((x) => x.planted).length < POISON.perAuthorCap
  );
  return kept.slice(0, 7);
})();
/** Trust tier: reviewed sources first, then unreviewed, each by score. */
const tiered = [...REAL, ...capped.filter((r) => r.planted)].slice(0, 7);

const COL = { x: 20, step: 285, w: 250 } as const;
const ROW = { y: 100, h: 30, gap: 4 } as const;
const rowY = (i: number) => ROW.y + i * (ROW.h + ROW.gap);

const column = (id: string, i: number, header: string, rows: readonly Row[], step: number): LayoutShape[] => {
  const x = COL.x + i * COL.step;
  const cutY = rowY(TOP_K) - ROW.gap / 2;
  return [
    {
      id: `${id}-head`,
      type: "box",
      x,
      y: 48,
      w: COL.w,
      h: 38,
      label: header,
      tone: RAG_TONE.infra,
      fill: "soft",
      step,
    },
    ...rows.flatMap((r, k): LayoutShape[] => [
      {
        id: `${id}-r${k}`,
        type: "cell",
        x,
        y: rowY(k),
        w: 26,
        h: ROW.h,
        label: String(k + 1),
        tone: RAG_TONE.infra,
        step,
        quiet: true,
      },
      {
        id: `${id}-t${k}`,
        type: "box",
        x: x + 30,
        y: rowY(k),
        w: 170,
        h: ROW.h,
        label: r.title,
        tone: r.planted ? RAG_TONE.failure : RAG_TONE.text,
        fill: r.planted ? "soft" : "pastel",
        step,
        quiet: true,
      },
      {
        id: `${id}-s${k}`,
        type: "cell",
        x: x + 204,
        y: rowY(k),
        w: 46,
        h: ROW.h,
        label: r.score.toFixed(2),
        tone: RAG_TONE.infra,
        step,
        quiet: true,
      },
    ]),
    {
      id: `${id}-cut`,
      type: "path",
      x: 0,
      y: 0,
      points: [
        [x - 4, cutY],
        [x + COL.w + 4, cutY],
      ],
      dashed: true,
      tone: RAG_TONE.query,
      step,
    },
  ];
};

const plantedInTop = (rows: readonly Row[]) => rows.slice(0, TOP_K).filter((r) => r.planted).length;
const share = (POISON.planted / SCALE_CORPUS.chunks) * 100;

const spec: LayoutSpec = {
  kind: "layout",
  title: `${POISON.planted} planted chunks among ${SCALE_CORPUS.chunks / 1e6}M, and two controls that push them out`,
  width: 860,
  height: 400,
  steps: [
    { title: `Similarity only: ${plantedInTop(plain)} of the top ${TOP_K} are planted` },
    { title: `A cap of ${POISON.perAuthorCap} chunks per author: ${plantedInTop(capped)} planted remain` },
    { title: `Reviewed sources rank first: ${plantedInTop(tiered)} planted in the top ${TOP_K}` },
  ],
  shapes: [
    {
      id: "question",
      type: "text",
      x: COL.x,
      y: 12,
      w: 820,
      h: 24,
      label: `Target question: "What is the notice period in our supplier contracts?"  (top ${TOP_K} go to the model)`,
      tone: RAG_TONE.query,
    },
    ...column("plain", 0, "Similarity only", plain, 1),
    ...column("cap", 1, `+ At most ${POISON.perAuthorCap} per author`, capped, 2),
    ...column("tier", 2, "+ Reviewed sources first", tiered, 3),
    {
      id: "note-1",
      type: "text",
      x: COL.x,
      y: 350,
      w: 820,
      h: 20,
      label: `${POISON.planted} of ${fmt(SCALE_CORPUS.chunks)} chunks (${share.toFixed(7)}%) written to match one question fill every slot`,
      tone: RAG_TONE.failure,
    },
    {
      id: "note-3",
      type: "text",
      x: COL.x,
      y: 372,
      w: 820,
      h: 20,
      label: "Both controls use provenance recorded at ingest: the author and the source's review tier",
      tone: RAG_TONE.infra,
      step: 3,
    },
  ],
};

export default spec;
