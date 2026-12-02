import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// What one RAG test case holds (page rag-test-sets-and-synthetic-data, "Core concepts"). Two cases share one question,
// the Q3 acquisition question from role-based-access-in-rag: the CEO's case expects an answer citing the board memo and
// the deal model; the intern's expects an abstention that reveals nothing. Every field after the question differs only
// because the persona differs, which is why the persona is part of the case.
// Rows: question · persona (principals, as on role-based-access-in-rag) · route · expected behaviour · reference answer
// · relevant sections pinned to document versions (resolved to chunk ids per index build) · source and strata tags.
// The right-hand column names the check that reads each field. Case ids, versions, build id and wording are
// ILLUSTRATIVE; the principals are role-based-access-in-rag's.
// Sources: the board memo sits in SharePoint (SCALE_CORPUS source "office"), the deal model in Google Drive ("sheets"),
// the press policy in Confluence ("office").
// Steps: none (one view).
// Geometry (880 wide): field names x 16 (w 150); case columns x 178 and x 440 (w 250); "read by" x 702 (w 162).
// Rows y 52 + 64 i, h 56; the question box spans both case columns.
// Tones: question orange, persona teal (filter values), expected behaviour and reference green (the answer), sections
// blue (documents), the rest neutral. One highlight: the intern's persona.

const office = SCALE_CORPUS.sources.find((s) => s.id === "office")!.id;
const sheets = SCALE_CORPUS.sources.find((s) => s.id === "sheets")!.id;

const COL = { field: 16, a: 178, b: 440, read: 702, fieldW: 150, caseW: 250, readW: 162 } as const;
const rowY = (i: number) => 52 + i * 64;
const H = 56;

type Tone = LayoutShape["tone"];
interface Row {
  field: string;
  read: string;
  tone: Tone;
  fill?: LayoutShape["fill"];
  a?: { label: string; sub?: string };
  b?: { label: string; sub?: string };
  both?: string;
}

const ROWS: Row[] = [
  { field: "Question", read: "every check", tone: RAG_TONE.query, both: "What is the plan for the Q3 acquisition?" },
  {
    field: "Persona",
    read: "the permission filter\nin the test run",
    tone: RAG_TONE.keyword,
    a: { label: "CEO · user:u-7f3a", sub: "exec, board, all-staff" },
    b: { label: "Intern · user:u-c91e", sub: "all-staff, interns, marketing" },
  },
  {
    field: "Route",
    read: "router accuracy",
    tone: RAG_TONE.infra,
    fill: "soft",
    a: { label: "searched" },
    b: { label: "searched" },
  },
  {
    field: "Expected behaviour",
    read: "abstention and\nleak checks",
    tone: RAG_TONE.answer,
    a: { label: "answer, with citations" },
    b: { label: "abstain", sub: "no title, count or hint of the memo" },
  },
  {
    field: "Reference answer",
    read: "answer correctness",
    tone: RAG_TONE.answer,
    a: { label: "Closes in Q3; price range\nfrom the deal model" },
    b: { label: "Nothing specific found;\npress policy: no comment" },
  },
  {
    field: "Relevant sections",
    read: "recall@k, context\nprecision",
    tone: RAG_TONE.text,
    a: { label: "board-memo §2 @ v3\ndeal-model Summary @ v7", sub: "→ chunk ids in build b-1127" },
    b: { label: "press-policy §1 @ v12", sub: "→ chunk ids in build b-1127" },
  },
  {
    field: "Source, tags",
    read: "per-stratum scores,\nretirement",
    tone: RAG_TONE.infra,
    fill: "soft",
    a: { label: "expert-written", sub: `${office} + ${sheets} · multi-hop · exec` },
    b: { label: "expert-written", sub: `${office} · permission · intern` },
  },
];

const shapes: LayoutShape[] = [
  { id: "h-field", type: "text", x: COL.field, y: 16, w: COL.fieldW, h: 24, label: "Field", tone: RAG_TONE.infra },
  { id: "h-a", type: "text", x: COL.a, y: 16, w: COL.caseW, h: 24, label: "Case ts-0412", tone: RAG_TONE.infra },
  { id: "h-b", type: "text", x: COL.b, y: 16, w: COL.caseW, h: 24, label: "Case ts-0413", tone: RAG_TONE.infra },
  { id: "h-read", type: "text", x: COL.read, y: 16, w: COL.readW, h: 24, label: "Read by", tone: RAG_TONE.infra },
];

ROWS.forEach((r, i) => {
  const y = rowY(i);
  shapes.push({
    id: `f${i}`,
    type: "cell",
    x: COL.field,
    y,
    w: COL.fieldW,
    h: H,
    label: r.field,
    tone: RAG_TONE.infra,
  });
  if (r.both) {
    shapes.push({
      id: `q${i}`,
      type: "box",
      x: COL.a,
      y,
      w: COL.b + COL.caseW - COL.a,
      h: H,
      label: r.both,
      tone: r.tone,
      fill: "pastel",
    });
  } else {
    (["a", "b"] as const).forEach((c) => {
      const v = r[c]!;
      shapes.push({
        id: `${c}${i}`,
        type: "box",
        x: COL[c],
        y,
        w: COL.caseW,
        h: H,
        label: v.label,
        sub: v.sub,
        tone: r.tone,
        fill: r.fill ?? "pastel",
        highlight: c === "b" && i === 1 ? true : undefined,
      });
    });
  }
  shapes.push({
    id: `r${i}`,
    type: "text",
    x: COL.read,
    y: y + 8,
    w: COL.readW,
    h: 40,
    label: r.read,
    tone: RAG_TONE.infra,
  });
});

const footY = rowY(ROWS.length) + 4;
shapes.push({
  id: "foot",
  type: "text",
  x: 16,
  y: footY,
  w: 848,
  h: 40,
  label:
    "One question, two cases: the persona changes the sections, the reference and the expected behaviour.\nSections are pinned to document versions and resolved to chunk ids per index build. Values illustrative.",
  tone: RAG_TONE.infra,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "What one RAG test case holds",
  width: 880,
  height: footY + 52,
  shapes,
};

export default spec;
