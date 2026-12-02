import type { LayoutShape, LayoutSpec, LayoutTone } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// Defence in depth for a RAG system (page rag-security-and-red-teaming, "Architecture"). Four layers, left to right
// in pipeline order: ingest, retrieve, generate, act. Each has three controls and a line on what it stops. Then one
// attack (a contractor's wiki page asking the assistant to email the chat to an outside address) passes three layers
// and is stopped by the fourth.
// Steps: 1 the four layers, their controls and what each stops · 2 the attack passes ingest and retrieval (the author
// may edit the wiki; the page ranks in the top 5 from a trusted source) · 3 it passes generation (marking retrieved
// text as data lowers the rate of obeying it, not to zero) · 4 the act layer holds the outside email for approval.
//
// Layout (860 × 350): four columns 190 wide, 20 apart, from x 20. Rows: layer header y 20 (h 44), controls y 74
// (h 66, three lines), "stops" text y 148, attack caption y 196, attack row y 226 (h 50), closing note y 300.
// Tones: ingest blue (documents), retrieve teal (filters), generate green (the LLM), act neutral; red only for the
// layers the attack gets through. The one highlight is the box where the attack stops.
// Facts: OWASP LLM01:2026 Prompt Injection says to apply its controls "as defense-in-depth, since no single control
// is sufficient" (https://genai.owasp.org/llm2026/llm012026-prompt-injection/, checked 2026-12-02). No numbers.

const COL = { x: 20, w: 190, gap: 20 } as const;
const cx = (i: number) => COL.x + i * (COL.w + COL.gap);
const ROW = { head: 20, ctrl: 74, stops: 148, cap: 196, attack: 226, note: 300 } as const;

const LAYERS: readonly {
  id: string;
  title: string;
  tone: LayoutTone;
  controls: string;
  stops: string;
  attack: string;
  attackStep: number;
}[] = [
  {
    id: "ingest",
    title: "1 Ingest",
    tone: RAG_TONE.text,
    controls: "Write permissions\nProvenance per chunk\nFlag instruction text",
    stops: "Stops: unknown authors,\nhidden-text tricks",
    attack: "Passes: the author\nmay edit the wiki",
    attackStep: 2,
  },
  {
    id: "retrieve",
    title: "2 Retrieve",
    tone: RAG_TONE.keyword,
    controls: "ACL filter in search\nTrust tiers by source\nCap chunks per author",
    stops: "Stops: leaks past ACLs,\none source filling top 5",
    attack: "Passes: ranks top 5,\ntrusted source",
    attackStep: 2,
  },
  {
    id: "generate",
    title: "3 Generate",
    tone: RAG_TONE.answer,
    controls: "Mark text as data\nCite every claim\nCheck the output",
    stops: "Lowers: obeying\nretrieved instructions",
    attack: "Passes: the model\nfollows it this time",
    attackStep: 3,
  },
  {
    id: "act",
    title: "4 Act",
    tone: RAG_TONE.infra,
    controls: "Least-privilege tools\nApproval for actions\nLink allow-list",
    stops: "Bounds: what a fooled\nmodel can do",
    attack: "Stopped: outside\nemail needs approval",
    attackStep: 4,
  },
];

const layerShapes = (l: (typeof LAYERS)[number], i: number): LayoutShape[] => {
  const stopped = l.id === "act";
  return [
    {
      id: `${l.id}-head`,
      type: "box",
      x: cx(i),
      y: ROW.head,
      w: COL.w,
      h: 44,
      label: l.title,
      tone: l.tone,
      fill: "pastel",
    },
    { id: `${l.id}-ctrl`, type: "box", x: cx(i), y: ROW.ctrl, w: COL.w, h: 66, label: l.controls, tone: l.tone },
    { id: `${l.id}-stops`, type: "text", x: cx(i), y: ROW.stops, w: COL.w, h: 36, label: l.stops, tone: l.tone },
    {
      id: `${l.id}-attack`,
      type: "box",
      x: cx(i),
      y: ROW.attack,
      w: COL.w,
      h: 50,
      label: l.attack,
      tone: stopped ? RAG_TONE.infra : RAG_TONE.failure,
      fill: stopped ? "paper" : "soft",
      step: l.attackStep,
      ...(stopped ? { highlight: true as const } : {}),
    },
  ];
};

const spec: LayoutSpec = {
  kind: "layout",
  title: "Four defence layers, and one attack that passes three of them",
  width: 860,
  height: 340,
  steps: [
    { title: "Four layers, in pipeline order, each stopping a different attack" },
    { title: "A contractor's wiki page passes ingest and retrieval" },
    { title: "Marking it as data lowers the odds; this time the model obeys" },
    { title: "The act layer holds the outside email for a person" },
  ],
  shapes: [
    ...LAYERS.flatMap(layerShapes),
    {
      id: "attack-cap",
      type: "text",
      x: COL.x,
      y: ROW.cap,
      w: 820,
      h: 22,
      label: "The attack: a contractor's wiki page tells the assistant to email the chat to an outside address",
      tone: RAG_TONE.failure,
      step: 2,
    },
    {
      id: "a1",
      type: "arrow",
      x: 0,
      y: 0,
      from: "ingest-attack",
      to: "retrieve-attack",
      tone: RAG_TONE.failure,
      packet: true,
      step: 2,
    },
    {
      id: "a2",
      type: "arrow",
      x: 0,
      y: 0,
      from: "retrieve-attack",
      to: "generate-attack",
      tone: RAG_TONE.failure,
      packet: true,
      step: 3,
    },
    {
      id: "a3",
      type: "arrow",
      x: 0,
      y: 0,
      from: "generate-attack",
      to: "act-attack",
      tone: RAG_TONE.failure,
      packet: true,
      step: 4,
    },
    {
      id: "note",
      type: "text",
      x: COL.x,
      y: ROW.note,
      w: 820,
      h: 24,
      label: "Layers 1 to 3 lower the rate of attacks that get through; layer 4 bounds what one can do",
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
