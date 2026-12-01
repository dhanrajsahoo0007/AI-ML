import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_FUNNEL, SCALE_INDEX } from "@/components/diagrams/presets/rag-scale";

// Three filters over the archive's 64M chunks and the search strategy that fits each (page
// metadata-extraction-and-enrichment, "Technical mechanics"). The share a filter keeps decides the strategy.
//
// Working (shares: 2% is SCALE_FUNNEL.filterShare; 90% and 0.005% are illustrative, defined here):
//   Broad, "not archived", keeps 90%: 64M × 0.9 = 57,600,000. Search first, then filter: ask for
//     ceil(100 ÷ 0.9) = 112 candidates and keep the 100 that pass.
//   Narrow, "my groups, finance, since 2024", keeps 2% = 1,280,000. Filtering after a top-100 search leaves
//     100 × 2% = 2 on average. An exact scan of the survivors as float32 reads 1.28M × 4,096 B = 5.24 GB, 0.52 s at
//     10 GB/s (SCALE_INDEX.scanGBPerSecond): too slow, so filter inside the ANN search.
//   Tiny, "one client matter", keeps 0.005% = 3,200 chunks. Exact scan: 3,200 × 4,096 B = 13.1 MB, 1.3 ms.
// Steps: 1 broad · 2 narrow, with the post-filter failure · 3 tiny · 4 the rule: estimate the share, then choose.
// Facts behind step 4 (checked 2026-12-01): Qdrant's query planner switches to a full scan when the estimated number of
// matching points is below full_scan_threshold (qdrant.tech/documentation/concepts/indexing); Weaviate switches to a
// flat search below flatSearchCutoff, default 40,000 (docs.weaviate.io config-refs vector-index); pgvector 0.8.0+
// iterative index scans keep scanning until enough rows pass (github.com/pgvector/pgvector).
//
// Geometry (860 × 410): three columns 250 wide at x 20, 305, 590. Per column: filter box, share bar (an outlined
// track as a path, the passing share as a teal cell), the count, the strategy box, a two-line note. Tones (three plus
// neutral): filters teal, search strategies violet, the post-filter failure red. "Filter during the search" is the
// one highlight.

const N = SCALE_CORPUS.chunks;
const K = SCALE_FUNNEL.candidates; // 100
const BYTES = SCALE_INDEX.bytes.float32; // 4,096
const scanSeconds = (chunks: number) => (chunks * BYTES) / 1e9 / SCALE_INDEX.scanGBPerSecond;

const COLS = [
  {
    id: "broad",
    filter: "Not archived",
    share: 0.9,
    strategy: "Search, then filter",
    how: "post-filter",
    note: `Fetch ${K} ÷ 0.9 = ${Math.ceil(K / 0.9)} candidates,\nkeep the ${K} that pass`,
  },
  {
    id: "narrow",
    filter: "My groups, finance,\nsince 2024",
    share: SCALE_FUNNEL.filterShare,
    strategy: "Filter during the search",
    how: "filterable HNSW, iterative scan",
    note: `Exact scan of ${(SCALE_FUNNEL.afterFilter / 1e6).toFixed(2)}M: ${scanSeconds(SCALE_FUNNEL.afterFilter).toFixed(2)} s.\nWalk the graph until ${K} pass.`,
  },
  {
    id: "tiny",
    filter: "One client matter",
    share: 0.00005,
    strategy: "Exact search",
    how: "on the survivors only",
    note: "",
  },
] as const;
const tinyChunks = N * COLS[2].share; // 3,200
const tinyNote = `${fmt(tinyChunks)} × ${fmt(BYTES)} B = ${((tinyChunks * BYTES) / 1e6).toFixed(1)} MB:\nan exact scan takes ${(scanSeconds(tinyChunks) * 1000).toFixed(1)} ms`;

const X = [20, 305, 590] as const;
const W = 250;
const Y = { filter: 34, bar: 116, count: 140, strategy: 176, note: 236, fail: 290 } as const;
const pct = (s: number) => `${+(s * 100).toFixed(3)}%`;

const columns: LayoutShape[] = COLS.flatMap((c, i): LayoutShape[] => {
  const x = X[i];
  const step = i + 1;
  const passW = Math.max(4, Math.round(W * c.share));
  return [
    {
      id: `${c.id}-filter`,
      type: "box",
      x,
      y: Y.filter,
      w: W,
      h: 64,
      label: c.filter,
      sub: `keeps ${pct(c.share)}`,
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step,
    },
    {
      id: `${c.id}-track`,
      type: "path",
      x: 0,
      y: 0,
      points: [
        [x, Y.bar],
        [x + W, Y.bar],
        [x + W, Y.bar + 18],
        [x, Y.bar + 18],
        [x, Y.bar],
      ],
      dashed: true,
      step,
    },
    {
      id: `${c.id}-pass`,
      type: "cell",
      x,
      y: Y.bar,
      w: passW,
      h: 18,
      tone: RAG_TONE.keyword,
      fill: "pastel",
      quiet: true,
      step,
    },
    {
      id: `${c.id}-count`,
      type: "text",
      x,
      y: Y.count,
      w: W,
      h: 20,
      label: `${fmt(N * c.share)} of ${N / 1e6}M pass`,
      tone: RAG_TONE.infra,
      quiet: true,
      step,
    },
    {
      id: `${c.id}-arrow`,
      type: "arrow",
      x: x + W / 2,
      y: Y.count + 22,
      w: 0,
      h: Y.strategy - Y.count - 24,
      step,
    },
    {
      id: `${c.id}-strategy`,
      type: "box",
      x,
      y: Y.strategy,
      w: W,
      h: 50,
      label: c.strategy,
      sub: c.how,
      tone: RAG_TONE.store,
      fill: "pastel",
      highlight: c.id === "narrow" ? true : undefined,
      step,
    },
    {
      id: `${c.id}-note`,
      type: "text",
      x,
      y: Y.note,
      w: W,
      h: 40,
      label: c.id === "tiny" ? tinyNote : c.note,
      tone: RAG_TONE.infra,
      quiet: true,
      step,
    },
  ];
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Filter selectivity decides the search strategy",
  width: 860,
  height: 410,
  steps: [
    { title: `Most chunks pass (${pct(COLS[0].share)}): search first, then filter` },
    {
      title: `${pct(SCALE_FUNNEL.filterShare)} pass: filter inside the search, or ${K} results shrink to ${K * SCALE_FUNNEL.filterShare}`,
    },
    { title: `A handful pass (${fmt(tinyChunks)}): skip the index and scan them exactly` },
    { title: "Estimate the share first, then pick the strategy" },
  ],
  shapes: [
    ...columns,
    {
      id: "narrow-fail",
      type: "cell",
      x: X[1],
      y: Y.fail,
      w: W,
      h: 34,
      label: `Filter after: ${K} × ${pct(SCALE_FUNNEL.filterShare)} = ${K * SCALE_FUNNEL.filterShare} left`,
      tone: RAG_TONE.failure,
      fill: "pastel",
      step: 2,
    },
    {
      id: "rule",
      type: "text",
      x: 20,
      y: 342,
      w: 820,
      h: 40,
      label:
        "Engines estimate how many chunks pass before they search: a small count gets an exact scan,\na middle one a filtered graph walk, a large one a normal search. Shares are illustrative except 2%.",
      tone: RAG_TONE.infra,
      step: 4,
    },
  ],
};

export default spec;
