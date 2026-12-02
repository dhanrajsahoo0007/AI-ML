import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, RESULTS, TOP_K } from "@/components/diagrams/presets/rag";

// Citation recall and citation precision on one cited answer (page rag-faithfulness-and-groundedness, "Technical
// mechanics"), scored the way ALCE defines them (Gao et al., EMNLP 2023, arXiv 2305.14627, checked 2026-12-02):
// - Citation recall of a sentence is 1 when it has at least one citation and its cited chunks, joined together,
//   entail it; the answer's recall is the mean over sentences.
// - A citation is "irrelevant" when it alone does not entail its sentence and the other citations still do. Its
//   precision is 1 when its sentence has recall 1 and it is not irrelevant; the answer's precision is the mean over
//   citations.
// The answer, its citations and which chunk supports which sentence are ILLUSTRATIVE. The prompt holds the top TOP_K
// = 5 chunks of RESULTS, numbered [1] to [5].
// Working:
// - Sentence 1 cites [2] and [4]. Neither alone entails it (it joins the reset article and the backup-code article);
//   together they do. Recall 1. Neither citation is irrelevant (removing one breaks the support): precision 1 and 1.
// - Sentence 2 cites [1] ("Change your password"), which does not entail it: recall 0, precision of [1] 0. Chunk [4]
//   does support it, so the sentence is faithful but wrongly cited.
// - Sentence 3 has no citation: recall 0, nothing to add to precision. No chunk supports it.
// - Citation recall = (1 + 0 + 0) ÷ 3 = 0.33. Citation precision = (1 + 1 + 0) ÷ 3 = 0.67.
//   Faithfulness of the same three sentences = 2 ÷ 3 = 0.67.
// Steps: 1 the answer, its citations and the chunks · 2 sentence 1 · 3 sentence 2 · 4 sentence 3 · 5 the scores.
// Geometry (740 wide): sentences x 20 (w 300, h 52) in rows y 64 + 104 i, verdict cells under each sentence
// (y + 60, h 30); citation chips x 340 (w 40, h 24, stacked); chunks x 470 (w 250, h 40) in rows y 64 + 52 j.
// Citation arrows turn at x 446 and enter their chunk level, so no arrow crosses a box.
// Tones (RAG_TONE): sentences green, chunks blue, citation chips neutral, verdicts lime, failures red.

interface Sentence {
  text: string;
  cites: number[];
  recall: 0 | 1;
  /** Some chunk in the prompt supports the sentence (faithfulness), whatever it cites. */
  supported: boolean;
  precision: string;
  note?: string;
}

const SENTENCES: Sentence[] = [
  {
    text: "Choose 'Forgot password' and enter a\nbackup code instead of the text code.",
    cites: [2, 4],
    recall: 1,
    supported: true,
    precision: "precision 1 and 1",
  },
  {
    text: "Each backup code works only once.",
    cites: [1],
    recall: 0,
    supported: true,
    precision: "precision 0",
    note: "Chunk [4] says so:\nfaithful, but cited\nto the wrong chunk",
  },
  {
    text: "Support can text you a new code.",
    cites: [],
    recall: 0,
    supported: false,
    precision: "no citation to score",
    note: "No chunk says so:\nunfaithful and\nuncited",
  },
];

const citations = SENTENCES.flatMap((s) => s.cites);
const recall = SENTENCES.reduce((sum, s) => sum + s.recall, 0) / SENTENCES.length; // 0.33
const precision = SENTENCES.reduce((sum, s) => sum + s.recall * s.cites.length, 0) / citations.length; // 0.67
const faithful = SENTENCES.filter((s) => s.supported).length; // 2: sentences 1 and 2
const faithfulness = faithful / SENTENCES.length; // 0.67

const rowY = (i: number) => 64 + i * 104;
const chunkY = (j: number) => 64 + j * 52;

const shapes: LayoutShape[] = [
  { id: "h-answer", type: "text", x: 20, y: 24, w: 300, h: 22, label: "The answer", tone: RAG_TONE.infra, step: 1 },
  { id: "h-cites", type: "text", x: 326, y: 24, w: 90, h: 22, label: "Cites", tone: RAG_TONE.infra, step: 1 },
  {
    id: "h-chunks",
    type: "text",
    x: 470,
    y: 24,
    w: 250,
    h: 22,
    label: `Chunks in the prompt (top ${TOP_K})`,
    tone: RAG_TONE.infra,
    step: 1,
  },
  ...RESULTS.slice(0, TOP_K).map((r, j): LayoutShape => ({
    id: `ch${j + 1}`,
    type: "box",
    x: 470,
    y: chunkY(j),
    w: 250,
    h: 40,
    label: `[${j + 1}] ${r.title}`,
    tone: RAG_TONE.text,
    fill: r.relevant ? "pastel" : "paper",
    step: 1,
  })),
];

SENTENCES.forEach((s, i) => {
  const y = rowY(i);
  const step = i + 2;
  const ok = s.recall === 1;
  shapes.push({
    id: `s${i}`,
    type: "box",
    x: 20,
    y,
    w: 300,
    h: 52,
    label: s.text,
    tone: RAG_TONE.answer,
    fill: "pastel",
    step: 1,
  });
  if (s.cites.length === 0) {
    shapes.push({
      id: `none${i}`,
      type: "text",
      x: 326,
      y: y + 16,
      w: 90,
      h: 20,
      label: "none",
      tone: RAG_TONE.infra,
      step: 1,
    });
  }
  s.cites.forEach((c, k) => {
    shapes.push(
      {
        id: `cite${i}-${c}`,
        type: "cell",
        x: 340,
        y: s.cites.length === 1 ? y + 14 : y + 2 + k * 26,
        w: 40,
        h: 24,
        label: `[${c}]`,
        tone: RAG_TONE.infra,
        step: 1,
      },
      {
        id: `to${i}-${c}`,
        type: "arrow",
        x: 0,
        y: 0,
        from: `cite${i}-${c}`,
        to: `ch${c}`,
        via: [[446, chunkY(c - 1) + 20]],
        step: 1,
      }
    );
  });
  shapes.push(
    {
      id: `rec${i}`,
      type: "cell",
      x: 20,
      y: y + 60,
      w: 96,
      h: 30,
      label: `recall ${s.recall}`,
      tone: ok ? RAG_TONE.rank : RAG_TONE.failure,
      fill: "pastel",
      step,
    },
    {
      id: `prec${i}`,
      type: "cell",
      x: 124,
      y: y + 60,
      w: 150,
      h: 30,
      label: s.precision,
      tone: s.cites.length === 0 ? RAG_TONE.infra : ok ? RAG_TONE.rank : RAG_TONE.failure,
      fill: "pastel",
      step,
    }
  );
  if (s.note) {
    shapes.push({
      id: `note${i}`,
      type: "text",
      x: 280,
      y: y + 52,
      w: 150,
      h: 50,
      label: s.note,
      tone: RAG_TONE.infra,
      step,
    });
  }
});

const SCORE_Y = rowY(3) + 14;
shapes.push(
  {
    id: "recall",
    type: "box",
    x: 20,
    y: SCORE_Y,
    w: 340,
    h: 52,
    label: `Citation recall = 1 ÷ ${SENTENCES.length} = ${recall.toFixed(2)}`,
    sub: "sentences fully backed by their citations",
    tone: RAG_TONE.rank,
    fill: "pastel",
    highlight: true,
    step: 5,
  },
  {
    id: "precision",
    type: "box",
    x: 380,
    y: SCORE_Y,
    w: 340,
    h: 52,
    label: `Citation precision = 2 ÷ ${citations.length} = ${precision.toFixed(2)}`,
    sub: "citations that help back their sentence",
    tone: RAG_TONE.rank,
    fill: "pastel",
    step: 5,
  },
  {
    id: "faith",
    type: "text",
    x: 20,
    y: SCORE_Y + 62,
    w: 700,
    h: 20,
    label: `Faithfulness of the same answer: ${faithful} ÷ ${SENTENCES.length} = ${faithfulness.toFixed(2)}. Citation scores see the wrong pointer; it cannot.`,
    tone: RAG_TONE.infra,
    step: 5,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "Citation recall and precision on one answer",
  width: 740,
  height: SCORE_Y + 94,
  steps: [
    { title: `Three sentences, ${citations.length} citations, all to chunks that were in the prompt` },
    { title: "Sentence 1: [2] and [4] together back it, and each is needed" },
    { title: "Sentence 2: [1] does not back it, though chunk [4] would" },
    { title: "Sentence 3: no citation, and no chunk says it" },
    {
      title: `Citation recall ${recall.toFixed(2)}, citation precision ${precision.toFixed(2)}`,
    },
  ],
  shapes,
};

export default spec;
