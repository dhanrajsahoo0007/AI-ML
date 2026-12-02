import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, SEMCACHE } from "@/components/diagrams/presets/rag";

// Leak paths after a correct retrieval filter (page role-based-access-in-rag, "Technical mechanics"). Six places where
// the intern of the page's scenario could still learn something about the board memo or the deal model, each with what
// the intern would see and the control that closes it. Static (no steps): a checklist the reader scans row by row.
//
// Local constants (ILLUSTRATIVE; the page's scenario): the CEO's cached answer, a deal digest built from the memo and
// the model, a fact saved to memory from the CEO's chat, a refusal that names the memo, a count of hidden results with
// the top score 0.91 (the memo chunk's similarity in rbac-candidates.ts), and a citation whose link title names the memo.
// The 5 ms cache hit is SEMCACHE.lookupMs in rag.ts (a cache lookup without the embedding step).
//
// Layout (880 × 420): a header row at y 20; six rows 44 tall, 54 apart from y 60: the path (box 150 at x 10), what the
// intern would see (box 330 at x 172, red: this is the failure) and the control (box 330 at x 540, teal: a filter-like
// rule), joined by an arrow; a closing note at y 388. Tones (two plus neutral): red for the leak, teal for the control.
// No external facts in this figure.

const ROWS = [
  {
    path: "Answer cache",
    leak: `The CEO's cached answer, served in ${SEMCACHE.lookupMs} ms`,
    fix: "Key: question + access scope + versions",
  },
  { path: "Summary", leak: "A deal digest built from memo + model", fix: "ACL = intersection of its sources" },
  { path: "Memory", leak: "A fact saved from the CEO's chat", fix: "Memory per user, filtered on read" },
  { path: "Refusal wording", leak: '"The board memo is restricted"', fix: "One reply for not found and not allowed" },
  { path: "Counts, scores", leak: '"3 results hidden", top score 0.91', fix: "No counts or scores sent to the client" },
  { path: "Citation link", leak: "A link title that names the memo", fix: "Cite prompt chunks only; source re-checks" },
] as const;

const Y0 = 60;
const PITCH = 54;
const H = 44;
const X = { path: 10, leak: 172, fix: 540 } as const;
const W = { path: 150, leak: 330, fix: 330 } as const;

const header = (id: string, x: number, w: number, label: string): LayoutShape => ({
  id,
  type: "text",
  x,
  y: 20,
  w,
  h: 24,
  label,
  tone: RAG_TONE.infra,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Where the intern could still see the CEO's content, and the control for each",
  width: 880,
  height: 420,
  shapes: [
    header("h-path", X.path, W.path, "Leak path"),
    header("h-leak", X.leak, W.leak, "What the intern would see"),
    header("h-fix", X.fix, W.fix, "Control"),
    ...ROWS.flatMap((r, i): LayoutShape[] => {
      const y = Y0 + i * PITCH;
      return [
        { id: `p${i}`, type: "box", x: X.path, y, w: W.path, h: H, label: r.path, tone: RAG_TONE.infra, fill: "soft" },
        {
          id: `l${i}`,
          type: "box",
          x: X.leak,
          y,
          w: W.leak,
          h: H,
          label: r.leak,
          tone: RAG_TONE.failure,
          fill: "soft",
        },
        { id: `f${i}`, type: "box", x: X.fix, y, w: W.fix, h: H, label: r.fix, tone: RAG_TONE.keyword, fill: "pastel" },
        { id: `a${i}`, type: "arrow", x: 0, y: 0, from: `l${i}`, to: `f${i}` },
      ];
    }),
    {
      id: "note",
      type: "text",
      x: 10,
      y: 388,
      w: 860,
      h: 20,
      label:
        "Each control applies the same principals as the search, wherever retrieved text is stored, reused or shown",
      tone: RAG_TONE.infra,
    },
  ],
};

export default spec;
