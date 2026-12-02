import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { cohensKappa } from "@/components/diagrams/presets/production";

// Where retrieval labels come from (page rag-retrieval-evaluation, "Architecture"). Steps:
// 1 the qrels the metrics read · 2 pooling: the union of several systems' top 20 is what gets judged · 3 people label a
// sample with written guidelines · 4 an LLM labels the whole pool, trusted only after its agreement with the people is
// checked · 5 clicks from the logs suggest questions and candidates, biased by position.
//
// Local constants (all illustrative; none is in a preset):
// - QUESTIONS = 1,000 golden questions (RAG Evaluation: about 1,000 to report five sources separately).
// - POOL_DEPTH = 20 from each of 3 systems = 60 candidates, of which UNIQUE = 38 are distinct after overlap.
//   1,000 × 38 = 38,000 question-chunk pairs to judge. (TREC pooled the top 100 of every run: Zobel, SIGIR 1998.)
// - SAMPLE = 200 pairs labelled by people and by the LLM. AGREE: both relevant 70, person yes / LLM no 12, person no /
//   LLM yes 18, both not relevant 100. Agreement = 170 / 200 = 0.85; chance = (82 × 88 + 118 × 112) / 200² = 0.51;
//   Cohen's κ = (0.85 − 0.51) / (1 − 0.51) = 0.69 (cohensKappa in presets/production.ts).
// Facts: unjudged documents are assumed not relevant (Zobel 1998; BEIR §6, arXiv:2104.08663); LLM labels at Bing
// "with accuracy as good as human labellers", sensitive to prompt paraphrases (Thomas et al., arXiv:2309.10621);
// clicks "informative but biased" (Joachims et al., SIGIR 2005). All checked 2026-12-02.
//
// Geometry: questions on the left, the three pooled systems, the pool, the qrels on the right; people, the LLM judge
// and the agreement check on a lower row; click logs bottom left. Tones: questions orange, pool and qrels blue, the LLM
// green, the agreement check lime (the one highlight); systems, people and clicks neutral.

const QUESTIONS = 1_000;
const POOL_DEPTH = 20;
const SYSTEMS = ["Keyword (BM25)", "Vector search", "Hybrid + rerank"] as const;
const UNIQUE = 38;
const PAIRS = QUESTIONS * UNIQUE; // 38,000
const SAMPLE = 200;
const AGREE = [
  [70, 12],
  [18, 100],
] as const; // rows: person yes / no; columns: LLM yes / no
const agreement = (AGREE[0][0] + AGREE[1][1]) / SAMPLE; // 0.85
const kappa = cohensKappa(AGREE.map((r) => [...r])); // 0.69

const box = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  sub: string,
  tone: LayoutShape["tone"],
  step: number,
  extra: Partial<LayoutShape> = {}
): LayoutShape => ({ id, type: "box", x, y, w, h, label, sub, tone, fill: "pastel", step, ...extra });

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

const SYS = { x: 250, w: 170, h: 46, y0: 40, gap: 16 } as const;
const sysY = (i: number) => SYS.y0 + i * (SYS.h + SYS.gap);

const spec: LayoutSpec = {
  kind: "layout",
  title: "Where retrieval labels come from",
  width: 860,
  height: 440,
  steps: [
    { title: "Qrels: one row per question and relevant section, with a grade" },
    { title: `Pooling: judge the union of ${SYSTEMS.length} systems' top ${POOL_DEPTH}` },
    { title: "People label a sample with written guidelines" },
    { title: "An LLM labels the whole pool, after its agreement with people is checked" },
    { title: "Clicks suggest questions and candidates; they are biased by position" },
  ],
  groups: [
    {
      id: "g-sys",
      title: "Pooled systems",
      tone: RAG_TONE.infra,
      x: SYS.x - 14,
      y: SYS.y0 - 30,
      w: SYS.w + 28,
      h: 3 * SYS.h + 2 * SYS.gap + 44,
    },
  ],
  shapes: [
    box("qs", 20, 102, 180, 56, "Golden questions", `${fmt(QUESTIONS)} (illustrative)`, RAG_TONE.query, 1),
    box("qrels", 680, 96, 160, 68, "Qrels", "question · section · grade", RAG_TONE.text, 1),
    {
      id: "qrels-note",
      type: "text",
      x: 664,
      y: 50,
      w: 192,
      h: 36,
      label: "what recall@k, MRR\nand nDCG read",
      tone: RAG_TONE.infra,
      step: 1,
    },

    ...SYSTEMS.map((s, i) =>
      box(`sys${i}`, SYS.x, sysY(i), SYS.w, SYS.h, s, `top ${POOL_DEPTH}`, RAG_TONE.infra, 2, { fill: "soft" })
    ),
    ...SYSTEMS.map((_, i) => arrow(`qs-sys${i}`, "qs", `sys${i}`, 2)),
    box("pool", 470, 96, 170, 68, "Pool", `${SYSTEMS.length} × ${POOL_DEPTH} → ${UNIQUE} unique`, RAG_TONE.text, 2),
    ...SYSTEMS.map((_, i) => arrow(`sys${i}-pool`, `sys${i}`, "pool", 2)),
    {
      id: "holes",
      type: "text",
      x: 456,
      y: 50,
      w: 200,
      h: 36,
      label: "not in the pool: assumed\nnot relevant (a hole)",
      tone: RAG_TONE.infra,
      step: 2,
    },

    box("people", 250, 270, 170, 56, "People", `${SAMPLE} pairs, guidelines`, RAG_TONE.infra, 3, { fill: "soft" }),
    arrow("pool-people", "pool", "people", 3, {
      via: [
        [555, 240],
        [335, 240],
      ],
    }),

    box("llm", 470, 270, 170, 56, "LLM judge", `all ${fmt(PAIRS)} pairs`, RAG_TONE.answer, 4),
    arrow("pool-llm", "pool", "llm", 4),
    box(
      "agree",
      680,
      270,
      160,
      56,
      `Agreement ${agreement.toFixed(2)}`,
      `Cohen's κ = ${kappa.toFixed(2)}`,
      RAG_TONE.rank,
      4,
      {
        highlight: true,
      }
    ),
    arrow("llm-agree", "llm", "agree", 4),
    arrow("people-agree", "people", "agree", 4, {
      via: [
        [335, 352],
        [760, 352],
      ],
    }),
    arrow("agree-qrels", "agree", "qrels", 4, { label: "if κ holds" }),

    box("clicks", 20, 270, 180, 56, "Click logs", "biased by position", RAG_TONE.infra, 5, { fill: "soft" }),
    arrow("clicks-qs", "clicks", "qs", 5, { label: "questions", dashed: true }),
    {
      id: "foot",
      type: "text",
      x: 20,
      y: 376,
      w: 820,
      h: 40,
      label: `${fmt(QUESTIONS)} questions × ${UNIQUE} pooled chunks = ${fmt(PAIRS)} pairs to label; people check ${SAMPLE} of them.\nPool depth, overlap and the agreement counts are illustrative.`,
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
