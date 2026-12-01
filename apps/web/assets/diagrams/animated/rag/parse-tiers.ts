import type { DiagramSpec } from "@/components/diagrams/types";
import { CORPUS, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS } from "@/components/diagrams/presets/rag-scale";

// The parsing hero (page document-parsing-and-layout, "Architecture"): the help centre's one HTML parser grows into a
// tiered parser router for Brightpost's document archive (presets/rag-scale.ts: 10.0M documents from 5 sources,
// 42.6M pages, 35.4M with a text layer, 7.2M scanned). Each step adds one tier and names the number that forces it.
//
// Steps: 1 one parser for 1,200 HTML articles · 2 five sources: detect the type from the file's bytes, office files,
// spreadsheets, chat and email go to format parsers · 3 PDFs: check every page for a usable text layer; 35.4M pages
// go to fast text extraction on CPU · 4 complex pages (columns, tables) go to a layout model · 5 the 7.2M scanned
// pages go to OCR with layout, the only expensive tier · 6 files that fail or time out go to a dead-letter queue.
//
// Layout: main row y 286 (files x 76 | detect 236 | text-layer check 405). Tiers in a column at x 605 (180 wide):
// format parsers y 84 and text extraction y 162 in the CPU zone (y 28 to 196), layout model y 286 and OCR y 364 in the
// GPU zone (y 230 to 406). Elements at x 800, y 225, entered from above and below by the outer tiers. The
// dead-letter queue at x 405, y 440, below the check, reached
// by corridors at y 440. Tones (two plus neutral and red): documents and parsers blue, routing neutral, the
// dead-letter queue red (where things break). The text-layer check is the accent: it decides the cost.
// No external facts in this figure.

const X = { files: 76, detect: 236, check: 405, tier: 605, out: 800 } as const;
const Y = { main: 286, native: 84, fast: 162, layout: 286, ocr: 364, out: 225, dlq: 440 } as const;
const M = (n: number) => `${(n / 1e6).toFixed(1)}M`;

const spec: DiagramSpec = {
  title: "Tiered parsing: each page goes to the cheapest parser that reads it",
  width: 880,
  height: 480,
  steps: [
    { title: `The help centre: one HTML parser for ${fmt(CORPUS.articles)} articles` },
    { title: `${SCALE_CORPUS.sources.length} sources: detect each file's type from its bytes` },
    { title: `PDFs: ${M(SCALE_CORPUS.textPages)} pages with a text layer go to fast extraction on CPU` },
    { title: "Columns and tables: a layout model for complex pages" },
    { title: `${M(SCALE_CORPUS.scannedPages)} scanned pages: OCR only where there is no text` },
    { title: "Failures and time-outs go to a dead-letter queue" },
  ],
  zones: [
    { id: "cpu", title: "CPU", tone: RAG_TONE.infra, x: 505, y: 28, w: 200, h: 168 },
    { id: "gpu", title: "GPU", tone: RAG_TONE.infra, x: 505, y: 230, w: 200, h: 176 },
  ],
  nodes: [
    {
      id: "files",
      label: "Files",
      sub: `up to ${SCALE_CORPUS.docs / 1e6}M docs`,
      icon: "folder",
      tone: RAG_TONE.text,
      x: X.files,
      y: Y.main,
      w: 140,
    },
    {
      id: "elements",
      label: "Elements",
      sub: "typed blocks",
      icon: "layers",
      tone: RAG_TONE.text,
      x: X.out,
      y: Y.out,
      w: 140,
    },

    // Step 2: type detection and the format parsers.
    {
      id: "detect",
      label: "Detect type",
      sub: "from the bytes",
      icon: "search",
      tone: RAG_TONE.infra,
      fill: "pastel",
      step: 2,
      x: X.detect,
      y: Y.main,
      w: 140,
    },
    {
      id: "native",
      label: "Format parsers",
      sub: "office, sheets, email",
      icon: "file",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 2,
      x: X.tier,
      y: Y.native,
      w: 180,
    },

    // Step 3: the text-layer check and fast extraction.
    {
      id: "check",
      label: "Text layer?",
      sub: "every PDF page",
      icon: "router",
      tone: RAG_TONE.infra,
      accent: true,
      step: 3,
      x: X.check,
      y: Y.main,
      w: 150,
    },
    {
      id: "fast",
      label: "Text extract",
      sub: `${M(SCALE_CORPUS.textPages)} pages`,
      icon: "cpu",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 3,
      x: X.tier,
      y: Y.fast,
      w: 180,
    },

    // Step 4: layout model. Step 5: OCR.
    {
      id: "layout",
      label: "Layout model",
      sub: "columns, tables",
      icon: "columns",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 4,
      x: X.tier,
      y: Y.layout,
      w: 180,
    },
    {
      id: "ocr",
      label: "OCR + layout",
      sub: `${M(SCALE_CORPUS.scannedPages)} scanned pages`,
      icon: "gpu",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 5,
      x: X.tier,
      y: Y.ocr,
      w: 180,
    },

    // Step 6: the dead-letter queue.
    {
      id: "dlq",
      label: "Dead letters",
      sub: "for a person",
      icon: "queue",
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 6,
      x: X.check,
      y: Y.dlq,
      w: 150,
    },
  ],
  edges: [
    // Step 1: one parser does everything.
    {
      from: "files",
      to: "elements",
      label: "one HTML parser",
      packet: true,
      until: 1,
      via: [
        [X.files, Y.out],
        [X.out - 100, Y.out],
      ],
    },

    // Step 2.
    { from: "files", to: "detect", packet: true, step: 2 },
    {
      from: "detect",
      to: "native",
      label: "not a PDF",
      labelAt: 0.35,
      packet: true,
      delay: 0.6,
      step: 2,
      via: [[X.detect, Y.native]],
    },
    { from: "native", to: "elements", packet: true, delay: 1.2, step: 2, via: [[X.out, Y.native]] },

    // Step 3.
    { from: "detect", to: "check", packet: true, delay: 0.6, step: 3 },
    { from: "check", to: "fast", packet: true, delay: 1.2, step: 3, via: [[X.check, Y.fast]] },
    { from: "fast", to: "elements", packet: true, delay: 1.8, step: 3 },

    // Step 4.
    { from: "check", to: "layout", packet: true, delay: 1.2, step: 4 },
    { from: "layout", to: "elements", packet: true, delay: 1.8, step: 4 },

    // Step 5.
    { from: "check", to: "ocr", packet: true, delay: 1.2, step: 5, via: [[X.check, Y.ocr]] },
    { from: "ocr", to: "elements", packet: true, delay: 1.8, step: 5, via: [[X.out, Y.ocr]] },

    // Step 6.
    {
      from: "detect",
      to: "dlq",
      label: "unknown",
      dashed: true,
      step: 6,
      via: [[X.detect, Y.dlq]],
    },
    {
      from: "ocr",
      to: "dlq",
      label: "timed out",
      dashed: true,
      step: 6,
      via: [[X.tier, Y.dlq]],
    },
  ],
};

export default spec;
