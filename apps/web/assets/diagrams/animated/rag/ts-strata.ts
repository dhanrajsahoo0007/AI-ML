import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The archive's test set laid out by stratum (page rag-test-sets-and-synthetic-data, "Technical mechanics"). Rows: the
// five sources of SCALE_CORPUS (searched questions) and the route that skips search (SCALE_TRAFFIC.skipRetrievalShare
// = 30% of messages). Columns: question type (single-hop, multi-hop, unanswerable, permission), the stratum total and
// its 95% margin of error. Every cell shows its count and its own margin.
//
// Local constants (ILLUSTRATIVE; none is in a preset):
// - PER_SOURCE = 200 searched cases per source: TYPES 110 single-hop + 40 multi-hop + 30 unanswerable + 20 permission.
// - ROUTE = 200 router cases: 120 that should skip search + 80 that must search although they look like chat.
// - Totals: searched 5 × 200 = 1,000 (types 550, 200, 150, 100); whole set 1,000 + 200 = 1,200.
// Margin of error, normal approximation at P = 0.90, as on rag-evaluation: 1.96 × sqrt(p (1 − p) ÷ n):
//   n = 200 → 1.96 × sqrt(0.09 ÷ 200) = ±4.2 points; n = 1,000 → ±1.9 (the hub's two figures);
//   n = 1,200 → ±1.7; 550 → ±2.5; 150 → ±4.8; 100 → ±5.9; 110 → ±5.6; 40 → ±9.3; 30 → ±10.7; 20 → ±13.1;
//   120 → ±5.4; 80 → ±6.6.
// Steps: none (one view).
// Geometry (880 wide): row labels x 16 (w 240); type cells x 268 + 104 j (w 96); stratum x 692 (w 80); margin x 784
// (w 80). Header y 20 (h 36); rows y 64 + 52 i (h 44); totals rows y 388 and 440.
// Tones: sources blue (documents), question types orange (the question), margins lime (a score's uncertainty), the
// route and totals neutral. One highlight: a multi-hop cell of 40, too thin to read as a rate.

const P = 0.9;
const moe = (n: number) => 1.96 * Math.sqrt((P * (1 - P)) / n) * 100;
const pm = (n: number) => `±${moe(n).toFixed(1)}`;

const TYPES = [
  { label: "Single-hop", n: 110 },
  { label: "Multi-hop", n: 40 },
  { label: "Unanswerable", n: 30 },
  { label: "Permission", n: 20 },
] as const;
const PER_SOURCE = TYPES.reduce((s, t) => s + t.n, 0); // 200
const SOURCES = SCALE_CORPUS.sources;
const SEARCHED = PER_SOURCE * SOURCES.length; // 1,000
const ROUTE = { skip: 120, search: 80 } as const;
const ROUTE_TOTAL = ROUTE.skip + ROUTE.search; // 200
const ALL = SEARCHED + ROUTE_TOTAL; // 1,200

const X = { label: 16, labelW: 240, type0: 268, typeStep: 104, typeW: 96, total: 692, margin: 784, colW: 80 } as const;
const typeX = (j: number) => X.type0 + j * X.typeStep;
const rowY = (i: number) => 64 + i * 52;
const H = 44;

const cell = (
  id: string,
  x: number,
  y: number,
  w: number,
  label: string,
  sub: string | undefined,
  tone: LayoutShape["tone"],
  extra: Partial<LayoutShape> = {}
): LayoutShape => ({ id, type: "cell", x, y, w, h: H, label, sub, tone, ...extra });

const shapes: LayoutShape[] = [
  { id: "h-src", type: "text", x: X.label, y: 20, w: X.labelW, h: 36, label: "Stratum", tone: RAG_TONE.infra },
  ...TYPES.map((t, j): LayoutShape => ({
    id: `h-t${j}`,
    type: "text",
    x: typeX(j),
    y: 20,
    w: X.typeW,
    h: 36,
    label: t.label,
    tone: RAG_TONE.infra,
  })),
  { id: "h-total", type: "text", x: X.total, y: 20, w: X.colW, h: 36, label: "Cases", tone: RAG_TONE.infra },
  { id: "h-moe", type: "text", x: X.margin, y: 20, w: X.colW, h: 36, label: "Margin", tone: RAG_TONE.infra },
];

SOURCES.forEach((s, i) => {
  const y = rowY(i);
  shapes.push({
    id: `src-${s.id}`,
    type: "box",
    x: X.label,
    y,
    w: X.labelW,
    h: H,
    label: s.label,
    sub: `${fmt(s.chunks)} chunks`,
    tone: RAG_TONE.text,
    fill: "pastel",
  });
  TYPES.forEach((t, j) =>
    shapes.push(
      cell(`c-${s.id}-${j}`, typeX(j), y, X.typeW, String(t.n), pm(t.n), RAG_TONE.query, {
        highlight: i === 0 && j === 1 ? true : undefined,
      })
    )
  );
  shapes.push(
    cell(`n-${s.id}`, X.total, y, X.colW, fmt(PER_SOURCE), undefined, RAG_TONE.infra),
    cell(`m-${s.id}`, X.margin, y, X.colW, pm(PER_SOURCE), undefined, RAG_TONE.rank, { fill: "pastel" })
  );
});

const routeY = rowY(SOURCES.length);
shapes.push(
  {
    id: "route",
    type: "box",
    x: X.label,
    y: routeY,
    w: X.labelW,
    h: H,
    label: "Route that skips search",
    sub: `${Math.round(SCALE_TRAFFIC.skipRetrievalShare * 100)}% of messages`,
    tone: RAG_TONE.infra,
    fill: "soft",
  },
  cell(
    "route-types",
    typeX(0),
    routeY,
    typeX(TYPES.length - 1) + X.typeW - typeX(0),
    `${ROUTE.skip} should skip search · ${ROUTE.search} must search`,
    `${pm(ROUTE.skip)} · ${pm(ROUTE.search)}`,
    RAG_TONE.infra
  ),
  cell("route-n", X.total, routeY, X.colW, fmt(ROUTE_TOTAL), undefined, RAG_TONE.infra),
  cell("route-m", X.margin, routeY, X.colW, pm(ROUTE_TOTAL), undefined, RAG_TONE.rank, { fill: "pastel" })
);

const totY = 388;
shapes.push(
  {
    id: "tot",
    type: "box",
    x: X.label,
    y: totY,
    w: X.labelW,
    h: H,
    label: "Searched, all sources",
    sub: "type totals",
    tone: RAG_TONE.infra,
    fill: "soft",
  },
  ...TYPES.map((t, j) =>
    cell(`tot-${j}`, typeX(j), totY, X.typeW, fmt(t.n * SOURCES.length), undefined, RAG_TONE.infra)
  ),
  cell("tot-n", X.total, totY, X.colW, fmt(SEARCHED), undefined, RAG_TONE.infra),
  cell("tot-m", X.margin, totY, X.colW, pm(SEARCHED), undefined, RAG_TONE.rank, { fill: "pastel" })
);

const moeY = 440;
shapes.push(
  {
    id: "moe",
    type: "box",
    x: X.label,
    y: moeY,
    w: X.labelW,
    h: H,
    label: "Margin per type",
    sub: `whole set ${fmt(ALL)}: ${pm(ALL)}`,
    tone: RAG_TONE.infra,
    fill: "soft",
  },
  ...TYPES.map((t, j) =>
    cell(`moe-${j}`, typeX(j), moeY, X.typeW, pm(t.n * SOURCES.length), undefined, RAG_TONE.rank, { fill: "pastel" })
  ),
  {
    id: "foot",
    type: "text",
    x: 16,
    y: 500,
    w: 848,
    h: 40,
    label: `Margin of error in points: 1.96 × √(p (1 − p) ÷ n) at p = ${P.toFixed(2)}. Each source row of ${PER_SOURCE} reads at ${pm(PER_SOURCE)};\na cell of 40 reads at ${pm(40)}, a flag, not an estimate. Counts illustrative.`,
    tone: RAG_TONE.infra,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "The archive's test set by stratum",
  width: 880,
  height: 552,
  shapes,
};

export default spec;
