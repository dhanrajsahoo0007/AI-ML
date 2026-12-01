import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// Reading order on one scanned page (page document-parsing-and-layout, "Core concepts"). Page 4 of a 12-page
// contract from the archive (presets/rag-scale.ts: contracts are 6,000 tokens = 12 pages at 500 tokens a page) is set
// in two columns, with a running header, a footnote and a page footer.
// Steps: 1 the page as an image · 2 a naive dump reads each printed line straight across both columns, so clause
// 4.1 and clause 4.3 alternate line by line, and the header and footer land in the text · 3 layout analysis finds the
// blocks and reads each column top to bottom (numbered order, rows 36 apart from y 100) · 4 the running header is dropped and the footer becomes
// the page number in metadata.
//
// Geometry: three groups side by side (page x 20, naive dump x 340, layout x 600). Rows share one y across the three
// groups so the eye reads straight across: header 56, first line of the top clauses 100, second line 132, lower
// clauses 172 and 204, footnote 244, footer 286. Boxes on the page are two half-width columns (x 36 and 176, 128
// wide) with a 12-unit gutter. Tones (three plus neutral): page text blue, the interleaved lines red (the failure),
// metadata teal, header and footer neutral. The 4.1 element is the one highlight.
// The clause wording is invented. No external facts in this figure.

const Y = { header: 56, top1: 100, top2: 132, low1: 172, low2: 204, note: 244, footer: 286 } as const;
const PAGE = { left: 36, right: 176, colW: 128, fullW: 268 } as const;
const DUMP = { x: 352, w: 216 } as const;
const OUT = { x: 612, w: 216 } as const;

const CLAUSES = [
  { id: "c41", x: PAGE.left, y: Y.top1, title: "4.1 Term", line: "3-year term" },
  { id: "c42", x: PAGE.left, y: Y.low1, title: "4.2 Renewal", line: "renews yearly" },
  { id: "c43", x: PAGE.right, y: Y.top1, title: "4.3 Termination", line: "90-day notice" },
  { id: "c44", x: PAGE.right, y: Y.low1, title: "4.4 Notice", line: "in writing" },
] as const;

const HEADER = "Supply Agreement · Confidential";
const NOTE = "¹ Days are calendar days";
const FOOTER = "Page 4 of 12";

// Step 1: the scanned page.
const page: LayoutShape[] = [
  {
    id: "p-header",
    type: "box",
    x: PAGE.left,
    y: Y.header,
    w: PAGE.fullW,
    h: 30,
    label: HEADER,
    tone: RAG_TONE.infra,
    fill: "soft",
  },
  ...CLAUSES.map((c): LayoutShape => ({
    id: `p-${c.id}`,
    type: "box",
    x: c.x,
    y: c.y,
    w: PAGE.colW,
    h: 60,
    label: c.title,
    sub: c.line,
    tone: RAG_TONE.text,
  })),
  { id: "p-note", type: "box", x: PAGE.left, y: Y.note, w: PAGE.fullW, h: 30, label: NOTE, tone: RAG_TONE.text },
  {
    id: "p-footer",
    type: "box",
    x: PAGE.left,
    y: Y.footer,
    w: PAGE.fullW,
    h: 30,
    label: FOOTER,
    tone: RAG_TONE.infra,
    fill: "soft",
  },
];

// Step 2: one printed line at a time, straight across both columns.
const [c41, c42, c43, c44] = CLAUSES;
const DUMP_ROWS = [
  { id: "header", y: Y.header, h: 30, label: HEADER, bad: false },
  { id: "top1", y: Y.top1, h: 28, label: `${c41.title} ${c43.title}`, bad: true },
  { id: "top2", y: Y.top2, h: 28, label: `${c41.line} ${c43.line}`, bad: true },
  { id: "low1", y: Y.low1, h: 28, label: `${c42.title} ${c44.title}`, bad: true },
  { id: "low2", y: Y.low2, h: 28, label: `${c42.line} ${c44.line}`, bad: true },
  { id: "note", y: Y.note, h: 30, label: NOTE, bad: false },
  { id: "footer", y: Y.footer, h: 30, label: FOOTER, bad: false },
] as const;
const dump: LayoutShape[] = DUMP_ROWS.map((r): LayoutShape => ({
  id: `d-${r.id}`,
  type: "cell",
  x: DUMP.x,
  y: r.y,
  w: DUMP.w,
  h: r.h,
  label: r.label,
  tone: r.bad ? RAG_TONE.failure : RAG_TONE.infra,
  quiet: r.id !== "top1",
  step: 2,
}));

// Step 3: blocks in reading order, each column top to bottom, the footnote last.
const ORDER = [
  { id: "c41", y: Y.top1, h: 28, label: `1 · ${c41.title}` },
  { id: "c42", y: Y.top1 + 36, h: 28, label: `2 · ${c42.title}` },
  { id: "c43", y: Y.top1 + 72, h: 28, label: `3 · ${c43.title}` },
  { id: "c44", y: Y.top1 + 108, h: 28, label: `4 · ${c44.title}` },
  { id: "note", y: Y.note, h: 30, label: "5 · Footnote ¹" },
] as const;
const ordered: LayoutShape[] = ORDER.map((o): LayoutShape => ({
  id: `o-${o.id}`,
  type: "box",
  x: OUT.x,
  y: o.y,
  w: OUT.w,
  h: o.h,
  label: o.label,
  tone: RAG_TONE.text,
  fill: "pastel",
  highlight: o.id === "c41" ? true : undefined,
  quiet: o.id !== "c41",
  step: 3,
}));

// Step 4: header and footer leave the text.
const meta: LayoutShape[] = [
  {
    id: "m-header",
    type: "cell",
    x: OUT.x,
    y: Y.header,
    w: OUT.w,
    h: 30,
    label: "Running header: dropped",
    tone: RAG_TONE.keyword,
    step: 4,
  },
  {
    id: "m-footer",
    type: "cell",
    x: OUT.x,
    y: Y.footer,
    w: OUT.w,
    h: 30,
    label: "Footer → page = 4",
    tone: RAG_TONE.keyword,
    step: 4,
  },
];

const spec: LayoutSpec = {
  kind: "layout",
  title: "Reading order on a two-column scanned page",
  width: 860,
  height: 352,
  steps: [
    { title: "A two-column contract page, scanned" },
    { title: "A naive dump reads each line across both columns" },
    { title: "Layout analysis reads each column top to bottom" },
    { title: "The header is dropped and the footer becomes the page number" },
  ],
  groups: [
    { id: "g-page", title: "Scanned page", tone: RAG_TONE.infra, x: 20, y: 28, w: 300, h: 310 },
    { id: "g-dump", title: "Naive dump, line by line", tone: RAG_TONE.infra, x: 340, y: 28, w: 240, h: 310 },
    { id: "g-out", title: "Layout analysis", tone: RAG_TONE.infra, x: 600, y: 28, w: 240, h: 310 },
  ],
  shapes: [...page, ...dump, ...ordered, ...meta],
};

export default spec;
