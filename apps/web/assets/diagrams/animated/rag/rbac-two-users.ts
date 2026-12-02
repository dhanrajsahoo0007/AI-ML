import type { DiagramSpec } from "@/components/diagrams/types";
import { ADVANCED, RAG_TONE, TOP_K } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// One question, two users (page role-based-access-in-rag, "Architecture"; the hero). Brightpost's CEO and a marketing
// intern ask "What is the plan for the Q3 acquisition?" of the archive (presets/rag-scale.ts: 64M chunks). The top row
// is the CEO's request, the bottom row the intern's, the middle row the services both requests share. Nodes keep their
// positions in every step.
//
// Steps: 1 the same question reaches the gateway twice · 2 the gateway validates each token and passes only the `sub`
// on · 3 the directory resolves each user's principals (user id + 3 groups) · 4 each request gets its own filter, built
// on the server · 5 filtered hybrid search and the reranker: the CEO keeps 5 chunks, the intern 2 · 6 the LLM is handed
// only permitted chunks · 7 two answers: the CEO's cites 3 documents, the intern's cites the press policy and says it
// found nothing more specific.
//
// Local constants (ILLUSTRATIVE; the page's scenario, same values as rbac-candidates.ts):
// - PRINCIPALS: CEO = user:u-7f3a + group:exec, group:board, group:all-staff; intern = user:u-c91e + group:all-staff,
//   group:interns, group:marketing. 4 each, 1 shared (all-staff).
// - KEPT: the reranker keeps TOP_K = 5 for the CEO and 2 for the intern (only the two press-policy chunks clear its
//   relevance threshold; the other all-staff candidates are about something else).
// - CEO_DOCS = 3 documents cited (board memo, deal model, press policy).
// Working: SCALE_CORPUS.chunks = 64,000,000; ADVANCED.candidates = 100 per request reach the reranker.
//
// Layout (880 × 380): three rows, CEO y 45, shared y 190, intern y 335; five columns 175 apart from x 90, cards 160
// wide. Edges run along the rows or straight between them; no edge crosses a card. Tones (four plus neutral): the
// principals and filters teal (filters), the index violet, the chunk lists blue, the LLM and answers green; users,
// gateway, directory and reranker neutral. No external facts in this figure.

const X = [90, 265, 440, 615, 790] as const;
const Y = { ceo: 45, mid: 190, intern: 335 } as const;
const W = 160;

const PRINCIPALS = { ceo: 4, intern: 4 } as const;
const KEPT = { ceo: TOP_K, intern: 2 } as const;
const CEO_DOCS = 3;

const spec: DiagramSpec = {
  title: "One question, two users: what each request carries",
  width: 880,
  height: 380,
  steps: [
    { title: "The same question arrives from the CEO and the intern" },
    { title: "Identity from the session: the gateway checks each token and passes on its sub" },
    { title: `The directory resolves ${PRINCIPALS.ceo} principals for each user; they share one` },
    { title: "Each request gets its own filter, built on the server" },
    { title: `Filtered hybrid search and rerank: ${KEPT.ceo} chunks for the CEO, ${KEPT.intern} for the intern` },
    { title: "The LLM is handed only the chunks each user may read" },
    { title: `Two answers: ${CEO_DOCS} documents cited, and "nothing more specific"` },
  ],
  zones: [],
  nodes: [
    // Step 1: the users and the gateway
    { id: "ceo", label: "CEO", sub: "sub u-7f3a", icon: "user-check", tone: RAG_TONE.infra, x: X[0], y: Y.ceo, w: W },
    {
      id: "intern",
      label: "Intern",
      sub: "sub u-c91e",
      icon: "graduation-cap",
      tone: RAG_TONE.infra,
      x: X[0],
      y: Y.intern,
      w: W,
    },
    {
      id: "gateway",
      label: "Gateway",
      sub: "token → sub",
      icon: "gateway",
      tone: RAG_TONE.infra,
      x: X[0],
      y: Y.mid,
      w: W,
    },

    // Step 2: the directory
    {
      id: "directory",
      label: "Directory",
      sub: "groups for a sub",
      icon: "registry",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[1],
      y: Y.mid,
      w: W,
    },

    // Step 3: principals
    {
      id: "ceo-p",
      label: "Principals",
      sub: "exec, board, staff",
      icon: "key",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: Y.ceo,
      w: W,
    },
    {
      id: "intern-p",
      label: "Principals",
      sub: "staff, interns, mkt",
      icon: "key",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 3,
      x: X[1],
      y: Y.intern,
      w: W,
    },

    // Step 4: filters
    {
      id: "ceo-f",
      label: "Filter",
      sub: `any of ${PRINCIPALS.ceo} ids`,
      icon: "policy",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 4,
      x: X[2],
      y: Y.ceo,
      w: W,
    },
    {
      id: "intern-f",
      label: "Filter",
      sub: `any of ${PRINCIPALS.intern} ids`,
      icon: "policy",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 4,
      x: X[2],
      y: Y.intern,
      w: W,
    },

    // Step 5: search, rerank, the kept chunks
    {
      id: "search",
      label: "Hybrid search",
      sub: `${SCALE_CORPUS.chunks / 1e6}M chunks`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      step: 5,
      x: X[2],
      y: Y.mid,
      w: W,
    },
    {
      id: "rerank",
      label: "Reranker",
      sub: `${ADVANCED.candidates} pairs each`,
      icon: "reranker",
      tone: RAG_TONE.infra,
      step: 5,
      x: X[3],
      y: Y.mid,
      w: W,
    },
    {
      id: "ceo-top",
      label: `Top ${KEPT.ceo}`,
      sub: "from 3 documents",
      icon: "chunk",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 5,
      x: X[3],
      y: Y.ceo,
      w: W,
    },
    {
      id: "intern-top",
      label: `Top ${KEPT.intern}`,
      sub: "press policy only",
      icon: "chunk",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 5,
      x: X[3],
      y: Y.intern,
      w: W,
    },

    // Step 6: the model
    {
      id: "llm",
      label: "LLM",
      sub: "one call each",
      icon: "model",
      tone: RAG_TONE.answer,
      step: 6,
      x: X[4],
      y: Y.mid,
      w: W,
    },

    // Step 7: the answers
    {
      id: "ceo-a",
      label: "Answer",
      sub: `cites ${CEO_DOCS} documents`,
      icon: "chat",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 7,
      x: X[4],
      y: Y.ceo,
      w: W,
    },
    {
      id: "intern-a",
      label: "Answer",
      sub: "nothing specific",
      icon: "chat",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 7,
      x: X[4],
      y: Y.intern,
      w: W,
    },
  ],
  edges: [
    // Step 1
    { from: "ceo", to: "gateway", label: "Q3 acquisition?", packet: true },
    { from: "intern", to: "gateway", label: "Q3 acquisition?", packet: true, delay: 0.4 },

    // Step 2
    { from: "gateway", to: "directory", packet: true },

    // Step 3
    { from: "directory", to: "ceo-p", packet: true },
    { from: "directory", to: "intern-p", packet: true },

    // Step 4
    { from: "ceo-p", to: "ceo-f", packet: true },
    { from: "intern-p", to: "intern-f", packet: true },

    // Step 5
    { from: "ceo-f", to: "search", label: "filter", packet: true },
    { from: "intern-f", to: "search", label: "filter", packet: true },
    { from: "search", to: "rerank", packet: true, delay: 0.6 },
    { from: "rerank", to: "ceo-top", packet: true, delay: 1.2 },
    { from: "rerank", to: "intern-top", packet: true, delay: 1.2 },

    // Step 6
    { from: "ceo-top", to: "llm", packet: true },
    { from: "intern-top", to: "llm", packet: true },

    // Step 7
    { from: "llm", to: "ceo-a", packet: true },
    { from: "llm", to: "intern-a", packet: true },
  ],
};

export default spec;
