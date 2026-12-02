import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { CORPUS, PROMPT, RAG_TONE, TOP_K, fmt } from "@/components/diagrams/presets/rag";

// The candidate lists side by side (page role-based-access-in-rag, "Technical mechanics"). The question "What is the
// plan for the Q3 acquisition?" against the archive, three ways: what an unfiltered search would rank (a comparison
// only; production never runs it), the CEO's filtered search and the intern's filtered search. Each row is a chunk:
// rank, title, who may read it, similarity score. Kept rows (the ones the reranker passes to the prompt) are pastel
// with a green rank cell.
// Steps: 1 the unfiltered ranking: 5 of the top 8 are restricted · 2 the CEO's filter: all 8 pass, the reranker keeps
// 5 · 3 the intern's filter: restricted chunks are never candidates, the list fills with all-staff chunks, and only the
// two press-policy chunks clear the reranker's threshold · 4 what each prompt holds and what each answer says.
//
// Local constants (ILLUSTRATIVE; the page's scenario, same values as rbac-two-users.ts and the page's tables):
// - READERS: board/exec = group:board, group:exec (board memo); finance/CEO = group:finance-leads, user:u-7f3a (deal
//   model); all staff = group:all-staff (press policy and the other all-staff pages).
// - CEO principals: user:u-7f3a, group:exec, group:board, group:all-staff → every reader set below matches.
// - Intern principals: user:u-c91e, group:all-staff, group:interns, group:marketing → only "all staff" matches.
// - Similarity scores and the reranker's choices are illustrative.
// Working (prompt sizes from rag.ts PROMPT): CEO 200 + 5 × 400 + 15 = 2,215 tokens; intern 200 + 2 × 400 + 15 =
// 1,015 tokens.
//
// Layout (880 × 470): three columns 280 wide, 290 apart from x 10: header box (y 40), eight rows (rank cell 22, title
// 120, readers cell 92, score cell 34; row 28, gap 4) from y 88, a note under each list at y 348; prompt boxes and answer
// lines under the two filtered columns in step 4 (y 380 and y 444). Tones (four plus neutral): chunks blue, reader
// cells teal (the filter field), kept-row rank cells green, prompts and answers green, notes orange for the question;
// headers and scores neutral. No external facts in this figure.

type Readers = "board/exec" | "finance/CEO" | "all staff";
type Row = { title: string; readers: Readers; score: number };

const ROWS: readonly Row[] = [
  { title: "Memo §2 offer", readers: "board/exec", score: 0.91 },
  { title: "Model: deal", readers: "finance/CEO", score: 0.88 },
  { title: "Memo §3 plan", readers: "board/exec", score: 0.86 },
  { title: "Model: savings", readers: "finance/CEO", score: 0.83 },
  { title: "Press policy §2", readers: "all staff", score: 0.79 },
  { title: "Memo §1 intro", readers: "board/exec", score: 0.77 },
  { title: "All-hands notes", readers: "all staff", score: 0.71 },
  { title: "Press policy §4", readers: "all staff", score: 0.69 },
  { title: "Brand guide", readers: "all staff", score: 0.58 },
  { title: "Travel policy", readers: "all staff", score: 0.52 },
  { title: "Expense FAQ", readers: "all staff", score: 0.49 },
  { title: "Holiday calendar", readers: "all staff", score: 0.47 },
  { title: "Office moves", readers: "all staff", score: 0.45 },
];

const MAY_READ = {
  ceo: new Set<Readers>(["board/exec", "finance/CEO", "all staff"]),
  intern: new Set<Readers>(["all staff"]),
} as const;

/** The reranker's picks for each user (illustrative): the CEO's top 5; for the intern only the two policy chunks. */
const KEPT = {
  ceo: new Set(ROWS.slice(0, TOP_K).map((r) => r.title)),
  intern: new Set(["Press policy §2", "Press policy §4"]),
} as const;

const SHOWN = 8;
const unfiltered = ROWS.slice(0, SHOWN);
const ceoRows = ROWS.filter((r) => MAY_READ.ceo.has(r.readers)).slice(0, SHOWN);
const internRows = ROWS.filter((r) => MAY_READ.intern.has(r.readers)).slice(0, SHOWN);
const restrictedForIntern = unfiltered.filter((r) => !MAY_READ.intern.has(r.readers)).length; // 5

const promptTokens = (chunks: number) => PROMPT.instructionTokens + chunks * CORPUS.chunkTokens + PROMPT.questionTokens;

const COL = { x: 10, step: 290, w: 280 } as const;
const ROW = { y: 88, h: 28, gap: 4 } as const;
const rowY = (i: number) => ROW.y + i * (ROW.h + ROW.gap);
const colX = (i: number) => COL.x + i * COL.step;

const list = (id: string, i: number, header: string, rows: readonly Row[], kept: Set<string>, step: number) => {
  const x = colX(i);
  const shapes: LayoutShape[] = [
    {
      id: `${id}-head`,
      type: "box",
      x,
      y: 40,
      w: COL.w,
      h: 36,
      label: header,
      tone: RAG_TONE.infra,
      fill: "soft",
      step,
    },
  ];
  rows.forEach((r, k) => {
    const on = kept.has(r.title);
    shapes.push(
      {
        id: `${id}-r${k}`,
        type: "cell",
        x,
        y: rowY(k),
        w: 22,
        h: ROW.h,
        label: String(k + 1),
        tone: on ? RAG_TONE.answer : RAG_TONE.infra,
        fill: on ? "pastel" : "soft",
        step,
        quiet: true,
      },
      {
        id: `${id}-t${k}`,
        type: "box",
        x: x + 26,
        y: rowY(k),
        w: 120,
        h: ROW.h,
        label: r.title,
        tone: RAG_TONE.text,
        fill: on ? "pastel" : "paper",
        step,
        quiet: true,
      },
      {
        id: `${id}-a${k}`,
        type: "cell",
        x: x + 150,
        y: rowY(k),
        w: 92,
        h: ROW.h,
        label: r.readers,
        tone: RAG_TONE.keyword,
        step,
        quiet: true,
      },
      {
        id: `${id}-s${k}`,
        type: "cell",
        x: x + 246,
        y: rowY(k),
        w: 34,
        h: ROW.h,
        label: r.score.toFixed(2),
        tone: RAG_TONE.infra,
        step,
        quiet: true,
      }
    );
  });
  return shapes;
};

const note = (id: string, i: number, label: string, step: number, tone = RAG_TONE.infra): LayoutShape => ({
  id,
  type: "text",
  x: colX(i),
  y: 348,
  w: COL.w,
  h: 20,
  label,
  tone,
  step,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "The same question, three candidate lists",
  width: 880,
  height: 470,
  steps: [
    { title: `Unfiltered (never run): ${restrictedForIntern} of the top ${SHOWN} are restricted` },
    { title: `The CEO's filter: all ${SHOWN} pass and the reranker keeps ${KEPT.ceo.size}` },
    { title: "The intern's filter: restricted chunks are never candidates" },
    { title: "What each prompt holds and what each answer says" },
  ],
  shapes: [
    {
      id: "question",
      type: "text",
      x: COL.x,
      y: 8,
      w: 860,
      h: 22,
      label: `Question: "What is the plan for the Q3 acquisition?"  ·  each row: rank, chunk, who may read it, similarity`,
      tone: RAG_TONE.query,
    },
    ...list("all", 0, "Unfiltered (comparison only)", unfiltered, new Set(), 1),
    note("note-all", 0, `${restrictedForIntern} of ${SHOWN} restricted for the intern`, 1),
    ...list("ceo", 1, "CEO: any of 4 principals", ceoRows, KEPT.ceo, 2),
    note("note-ceo", 1, `Reranker keeps rows 1 to ${KEPT.ceo.size}`, 2),
    ...list("intern", 2, "Intern: any of 4 principals", internRows, KEPT.intern, 3),
    note("note-intern", 2, "Reranker keeps rows 1 and 3 only", 3),

    // Step 4: prompts and answers
    {
      id: "prompt-ceo",
      type: "box",
      x: colX(1),
      y: 380,
      w: COL.w,
      h: 50,
      label: `CEO prompt: ${KEPT.ceo.size} chunks`,
      sub: `200 + ${KEPT.ceo.size} × 400 + 15 = ${fmt(promptTokens(KEPT.ceo.size))} tokens`,
      tone: RAG_TONE.answer,
      fill: "soft",
      step: 4,
    },
    {
      id: "prompt-intern",
      type: "box",
      x: colX(2),
      y: 380,
      w: COL.w,
      h: 50,
      label: `Intern prompt: ${KEPT.intern.size} chunks`,
      sub: `200 + ${KEPT.intern.size} × 400 + 15 = ${fmt(promptTokens(KEPT.intern.size))} tokens`,
      tone: RAG_TONE.answer,
      fill: "soft",
      step: 4,
    },
    {
      id: "answer-ceo",
      type: "text",
      x: colX(1),
      y: 440,
      w: COL.w,
      h: 20,
      label: "Answer cites memo, model, press policy",
      tone: RAG_TONE.answer,
      step: 4,
    },
    {
      id: "answer-intern",
      type: "text",
      x: colX(2),
      y: 440,
      w: COL.w,
      h: 20,
      label: "No plan found; cites press policy",
      tone: RAG_TONE.answer,
      step: 4,
    },
    {
      id: "note-step4",
      type: "text",
      x: colX(0),
      y: 395,
      w: COL.w,
      h: 20,
      label: "Same index, same code, other principals",
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
