import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { QUESTIONS, RAG_TONE, RESULTS, TOP_K, fmt } from "@/components/diagrams/presets/rag";

// Team-draft interleaving of two retrievers for one question (page rag-online-evaluation-and-feedback, "Technical
// mechanics"). Retriever A is the current index (its top 5 is the help centre's RESULTS, presets/rag.ts); retriever B
// is a candidate with a new embedding model (ILLUSTRATIVE ranking of the same help-centre chunks). Team-draft builds the
// prompt's 5 chunks: each round a coin picks which retriever chooses first, and each takes its best chunk not yet taken
// (Radlinski, Kurup and Joachims, CIKM 2008, as described in Chapelle et al., ACM TOIS 2012, Algorithm 2). The answer
// cites three chunks; the user clicks one; the click is credited to the team that picked it.
//
// Draft, with coins fixed for the figure (round 1 B, round 2 A, round 3 B):
//   R1: B picks "Reset a forgotten password" (B1); A picks "Change your password" (A1).
//   R2: A picks "Update your phone number" (A3; A2 is taken); B picks "Lost phone: use a backup code" (B2).
//   R3: B picks "No backup codes: verify your ID" (B3); the prompt is full at TOP_K = 5.
// Teams: A 2 chunks, B 3. With an odd k the last round's coin gives one team the extra slot, so it evens out over
// questions. Credit: the user clicks the citation of chunk 4 (team B), so hb = 1 > ha = 0 and B wins this question.
// Tally (ILLUSTRATIVE): of 10,000 questions with a citation click, B wins 4,600, A wins 4,000, ties 1,400.
//   Δ for B = (wins(B) + ties ÷ 2) ÷ all − 0.5 = (4,600 + 700) ÷ 10,000 − 0.5 = 0.03 (Chapelle et al., eq. 4).
//   Sign test on the 8,600 non-ties: B share 4,600 ÷ 8,600 = 0.535; z = (0.535 − 0.5) ÷ (0.5 ÷ √8,600) = 6.5.
// Facts checked 2026-12-02 at the Chapelle et al. author PDF (see NOTES.md).
//
// Steps (five): 1 two rankings for one question · 2 team-draft fills the prompt · 3 the answer cites three chunks and
// the user clicks one · 4 the click credits the team that picked it · 5 the tally over many questions.
// Geometry (880 × 560): list A x 16 (rank 28 + title 240), list B x 320; question box x 616; prompt rows y 312 + 36 i
// (position 28, title 240, team 44, round 84, citation 150); outcome x 616 y 312; tally x 616 y 392; footnote y 512.
// Tones (four plus neutral): team A violet (the current index), team B pink (the new embedding model), the question
// orange, citation and click green. Relevant chunks are pastel, others paper. One highlight: the clicked citation.

const A_TONE = RAG_TONE.store;
const B_TONE = RAG_TONE.embedding;

const relevant = new Set(RESULTS.filter((r) => r.relevant).map((r) => r.title));
const LIST_A = RESULTS.slice(0, TOP_K).map((r) => r.title);
const LIST_B = [
  RESULTS[1].title, // Reset a forgotten password
  RESULTS[3].title, // Lost phone: use a backup code
  RESULTS[6].title, // No backup codes: verify your ID
  RESULTS[0].title, // Change your password
  RESULTS[5].title, // Locked out after failed sign-ins
];

/** Team-draft interleaving (Chapelle et al. 2012, Algorithm 2) with the coin flips given in order. */
function teamDraft(a: readonly string[], b: readonly string[], coins: readonly ("A" | "B")[], k: number) {
  const out: { title: string; team: "A" | "B"; round: number }[] = [];
  const taken = new Set<string>();
  let na = 0;
  let nb = 0;
  let round = 0;
  let coin = 0;
  const next = (list: readonly string[]) => list.find((t) => !taken.has(t))!;
  while (out.length < k) {
    let team: "A" | "B";
    if (na < nb) team = "A";
    else if (nb < na) team = "B";
    else {
      team = coins[coin++];
      round++;
    }
    const title = next(team === "A" ? a : b);
    taken.add(title);
    out.push({ title, team, round });
    if (team === "A") na++;
    else nb++;
  }
  return out;
}

const COINS = ["B", "A", "B"] as const;
const PROMPT = teamDraft(LIST_A, LIST_B, COINS, TOP_K);
const CITED = new Set([0, 3, 4]); // the answer cites prompt chunks 1, 4 and 5
const CLICKED = 3; // the user clicks the citation of chunk 4
const clickedTeam = PROMPT[CLICKED].team; // "B"

const TALLY = { b: 4_600, a: 4_000, ties: 1_400 } as const;
const all = TALLY.a + TALLY.b + TALLY.ties; // 10,000
const delta = (TALLY.b + TALLY.ties / 2) / all - 0.5; // 0.03
const nonTies = TALLY.a + TALLY.b; // 8,600
const z = (TALLY.b / nonTies - 0.5) / (0.5 / Math.sqrt(nonTies)); // 6.5

const ROW_H = 30;
const listY = (i: number) => 72 + i * 36;
const promptY = (i: number) => 312 + i * 36;

const list = (id: string, x: number, titles: readonly string[], tone: LayoutShape["tone"]): LayoutShape[] =>
  titles.flatMap((t, i): LayoutShape[] => [
    { id: `${id}-r${i + 1}`, type: "cell", x, y: listY(i), w: 28, h: ROW_H, label: String(i + 1), tone, quiet: true },
    {
      id: `${id}-t${i + 1}`,
      type: "box",
      x: x + 32,
      y: listY(i),
      w: 240,
      h: ROW_H,
      label: t,
      tone,
      fill: relevant.has(t) ? "pastel" : "paper",
    },
  ]);

const shapes: LayoutShape[] = [
  ...list("a", 16, LIST_A, A_TONE),
  ...list("b", 320, LIST_B, B_TONE),
  {
    id: "question",
    type: "box",
    x: 616,
    y: 72,
    w: 256,
    h: 64,
    label: QUESTIONS.main.replace(" if ", "\nif "),
    tone: RAG_TONE.query,
    fill: "pastel",
  },
  {
    id: "question-note",
    type: "text",
    x: 616,
    y: 146,
    w: 256,
    h: 60,
    label: "Shaded: chunks the answer needs.\nA has two in its top 5, B three.",
    tone: RAG_TONE.infra,
    quiet: true,
  },
  ...PROMPT.flatMap((p, i): LayoutShape[] => {
    const tone = p.team === "A" ? A_TONE : B_TONE;
    return [
      {
        id: `p-r${i + 1}`,
        type: "cell",
        x: 16,
        y: promptY(i),
        w: 28,
        h: ROW_H,
        label: String(i + 1),
        step: 2,
        quiet: true,
      },
      {
        id: `p-t${i + 1}`,
        type: "box",
        x: 48,
        y: promptY(i),
        w: 240,
        h: ROW_H,
        label: p.title,
        tone,
        fill: relevant.has(p.title) ? "pastel" : "paper",
        step: 2,
      },
      {
        id: `p-team${i + 1}`,
        type: "cell",
        x: 296,
        y: promptY(i),
        w: 44,
        h: ROW_H,
        label: p.team,
        tone,
        step: 2,
        quiet: true,
      },
      {
        id: `p-round${i + 1}`,
        type: "cell",
        x: 348,
        y: promptY(i),
        w: 84,
        h: ROW_H,
        label: `round ${p.round}`,
        step: 2,
        quiet: true,
      },
    ];
  }),
  ...[...CITED].map((i): LayoutShape => ({
    id: `p-cite${i + 1}`,
    type: "cell",
    x: 440,
    y: promptY(i),
    w: 150,
    h: ROW_H,
    label: i === CLICKED ? "cited, clicked" : "cited",
    tone: RAG_TONE.answer,
    fill: i === CLICKED ? "pastel" : "soft",
    highlight: i === CLICKED ? true : undefined,
    step: 3,
  })),
  {
    id: "outcome",
    type: "box",
    x: 616,
    y: 312,
    w: 256,
    h: 64,
    label: `This question: B 1, A 0`,
    sub: `the click goes to team ${clickedTeam}: ${clickedTeam} wins`,
    tone: RAG_TONE.infra,
    step: 4,
  },
  {
    id: "tally",
    type: "box",
    x: 616,
    y: 392,
    w: 256,
    h: 104,
    label: `${fmt(all)} questions with a click:\nB ${fmt(TALLY.b)} · A ${fmt(TALLY.a)} · ties ${fmt(TALLY.ties)}\nΔ = +${delta.toFixed(2)} for B, z = ${z.toFixed(1)}`,
    tone: RAG_TONE.infra,
    fill: "soft",
    step: 5,
  },
  {
    id: "foot",
    type: "text",
    x: 16,
    y: 508,
    w: 856,
    h: 40,
    label:
      "Each round a coin picks which retriever chooses first; each takes its best chunk not yet in the prompt.\nRankings of B and the tally are illustrative. Δ = (wins + ties ÷ 2) ÷ questions − 0.5.",
    tone: RAG_TONE.infra,
    step: 5,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Team-draft interleaving of two retrievers in one prompt",
  width: 880,
  height: 560,
  groups: [
    { id: "g-a", title: "Retriever A: current index", tone: A_TONE, x: 8, y: 32, w: 288, h: 222 },
    { id: "g-b", title: "Retriever B: new embeddings", tone: B_TONE, x: 312, y: 32, w: 288, h: 222 },
    { id: "g-p", title: "The prompt: 5 chunks, drafted", tone: RAG_TONE.infra, x: 8, y: 272, w: 592, h: 222 },
  ],
  shapes,
  steps: [
    { title: "Two retrievers rank the same question" },
    { title: "Team-draft fills the prompt, a coin per round" },
    { title: "The answer cites three chunks; the user clicks one" },
    { title: "The click is credited to the team that picked it" },
    { title: "Over many questions: wins, ties and Δ" },
  ],
};

export default spec;
