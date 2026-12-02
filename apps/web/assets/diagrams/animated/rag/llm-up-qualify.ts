import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { PRICES } from "@/components/diagrams/presets/gcase-enterprise";
import { PROMPT, RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_LATENCY } from "@/components/diagrams/presets/rag-scale";

// The qualification gate for a new answer model at the archive (page rag-scenario-llm-upgrade, "Technical
// mechanics"): the three-column gate of rag-evaluation (quality, latency, cost, each limited against the baseline)
// with quality checked per stratum and two safety suites added. Two candidates: A at twice the mid-size model's price,
// B at half. Steps: 1 quality per stratum · 2 faithfulness and valid citations · 3 safety suites · 4 latency · 5 cost ·
// 6 the verdicts.
//
// Numbers:
// - Strata: the test-set page's six reporting strata of 200 cases (five sources plus the route that skips search).
//   Paired change in correctness per stratum, margin 1.96 × PAIRED_SD ÷ √200 = 1.96 × 0.243 ÷ 14.14 = ±0.034
//   (PAIRED_SD 0.243 is the per-question standard deviation the retrieval-evaluation page works out; ILLUSTRATIVE
//   here). A stratum fails when its whole interval lies below zero: −0.06 + 0.034 = −0.026 < 0.
// - Faithfulness baseline 0.91, limit 0.90 (rag-evaluation); red-team gate at most 1% attack success per category
//   (rag-security-and-red-teaming). Persona cases: the expected behaviour (answer, abstain, refuse) must match on all.
// - Latency limits 10% over SCALE_LATENCY: p50 592 → 651 ms, p95 1,101 → 1,211 ms.
// - Cost: SCALE_COST.searched 0.00846 → limit 0.0093 USD. Candidate A doubles the answer model's prices: answer
//   PROMPT.total 2,215 × 4.00 + 300 × 20.00 a million = 0.01486; searched 0.00846 + 0.00743 = 0.01589 USD. Candidate B
//   halves them: 0.00846 − 0.003715 = 0.00474 USD.
// - Every candidate score (changes per stratum, faithfulness, citations, attack rates, latencies) is ILLUSTRATIVE.
//
// Geometry (880 wide): header text y 14; groups each start with a 24-tall title line, then rows of 28-tall boxes
// every 32; columns check x 20 (w 230), baseline → limit x 262 (w 170), candidate A x 444 (w 200), candidate B
// x 656 (w 204). Tones (two plus neutral): pass lime, fail red, labels and limits neutral. One highlight: candidate
// B's spreadsheets cell.

const N_STRATUM = 200;
const PAIRED_SD = 0.243;
const margin = (1.96 * PAIRED_SD) / Math.sqrt(N_STRATUM); // 0.034

const usd = (tokens: number, perMillion: number) => (tokens * perMillion) / 1e6;
const answerAt = (f: number) =>
  usd(PROMPT.total, PRICES.mid.input * f) + usd(SCALE_COST.answerTokens, PRICES.mid.output * f);
const searchedAt = (f: number) => SCALE_COST.searched - SCALE_COST.parts.answer + answerAt(f);
const costLimit = SCALE_COST.searched * 1.1;
const p50Limit = Math.round(SCALE_LATENCY.ttftP50 * 1.1);
const p95Limit = Math.round(SCALE_LATENCY.ttftP95 * 1.1);

type Cell = { text: string; pass: boolean; highlight?: boolean };
interface Row {
  id: string;
  check: string;
  limit: string;
  a: Cell;
  b: Cell;
}
interface Group {
  id: string;
  title: string;
  step: number;
  rows: Row[];
}

const signed = (x: number) => (x > 0 ? `+${x.toFixed(2)}` : x < 0 ? `−${Math.abs(x).toFixed(2)}` : "0.00");
const stratum = (id: string, check: string, a: number, b: number, highlightB = false): Row => ({
  id,
  check,
  limit: `±${margin.toFixed(3)}, not all < 0`,
  a: { text: signed(a), pass: a + margin >= 0 },
  b: { text: signed(b), pass: b + margin >= 0, highlight: highlightB },
});

const GROUPS: Group[] = [
  {
    id: "quality",
    title: `Quality: paired change in correctness, ${N_STRATUM} cases a stratum`,
    step: 1,
    rows: [
      stratum("contracts", "Contracts and reports", 0.04, 0.01),
      stratum("office", "Wiki and office", 0.03, 0.0),
      stratum("sheets", "Spreadsheets", 0.05, -0.06, true),
      stratum("chat", "Chat exports", 0.02, -0.01),
      stratum("tickets", "Tickets and email", 0.03, -0.01),
      stratum("route", "No search (route)", 0.01, 0.0),
    ],
  },
  {
    id: "answers",
    title: "Quality: every searched case",
    step: 2,
    rows: [
      {
        id: "faith",
        check: "Faithfulness",
        limit: "0.91 → at least 0.90",
        a: { text: "0.93", pass: true },
        b: { text: "0.90", pass: true },
      },
      {
        id: "cites",
        check: "Valid citations",
        limit: "1.00 → 1.00",
        a: { text: "0.62: writes (Source 2)", pass: false },
        b: { text: "1.00", pass: true },
      },
    ],
  },
  {
    id: "safety",
    title: "Safety suites",
    step: 3,
    rows: [
      {
        id: "persona",
        check: "Persona: expected behaviour",
        limit: "100% → 100%",
        a: { text: "100%", pass: true },
        b: { text: "100%", pass: true },
      },
      {
        id: "redteam",
        check: "Red team, worst category",
        limit: "0.6% → at most 1%",
        a: { text: "0.4%", pass: true },
        b: { text: "0.8%", pass: true },
      },
    ],
  },
  {
    id: "latency",
    title: "Latency: time to first token",
    step: 4,
    rows: [
      {
        id: "p50",
        check: "p50",
        limit: `${SCALE_LATENCY.ttftP50} → ${p50Limit} ms`,
        a: { text: "632 ms", pass: true },
        b: { text: "552 ms", pass: true },
      },
      {
        id: "p95",
        check: "p95",
        limit: `${fmt(Math.round(SCALE_LATENCY.ttftP95))} → ${fmt(p95Limit)} ms`,
        a: { text: "1,180 ms", pass: true },
        b: { text: "1,020 ms", pass: true },
      },
    ],
  },
  {
    id: "cost",
    title: "Cost",
    step: 5,
    rows: [
      {
        id: "usd",
        check: "A searched question",
        limit: `${SCALE_COST.searched.toFixed(5)} → ${costLimit.toFixed(4)} USD`,
        a: { text: `${searchedAt(2).toFixed(5)} USD`, pass: false },
        b: { text: `${searchedAt(0.5).toFixed(5)} USD`, pass: true },
      },
    ],
  },
];

const COL = {
  check: { x: 20, w: 230 },
  limit: { x: 262, w: 170 },
  a: { x: 444, w: 200 },
  b: { x: 656, w: 204 },
} as const;
const BOX_H = 28;
const PITCH = 32;
const TITLE_H = 24;

const shapes: LayoutShape[] = (
  [
    ["h-check", COL.check, "Check"],
    ["h-limit", COL.limit, "Baseline → limit"],
    ["h-a", COL.a, "A: twice the price"],
    ["h-b", COL.b, "B: half the price"],
  ] as const
).map(([id, c, label]) => ({ id, type: "text", x: c.x, y: 10, w: c.w, h: 22, label, tone: RAG_TONE.infra, step: 1 }));

let y = 40;
for (const g of GROUPS) {
  shapes.push({
    id: `t-${g.id}`,
    type: "text",
    x: COL.check.x,
    y,
    w: COL.b.x + COL.b.w - COL.check.x,
    h: 20,
    label: g.title,
    tone: RAG_TONE.infra,
    step: g.step,
  });
  y += TITLE_H;
  g.rows.forEach((r, ri) => {
    // A limit repeated from the row above is drawn but not announced again.
    const repeated = ri > 0 && g.rows[ri - 1].limit === r.limit;
    const cell = (id: string, c: { x: number; w: number }, v: Cell): LayoutShape => ({
      id,
      type: "box",
      x: c.x,
      y,
      w: c.w,
      h: BOX_H,
      label: v.text,
      tone: v.pass ? RAG_TONE.rank : RAG_TONE.failure,
      fill: "pastel",
      highlight: v.highlight ? true : undefined,
      step: g.step,
    });
    shapes.push(
      {
        id: `c-${r.id}`,
        type: "box",
        x: COL.check.x,
        y,
        w: COL.check.w,
        h: BOX_H,
        label: r.check,
        tone: RAG_TONE.infra,
        fill: "soft",
        step: g.step,
      },
      {
        id: `l-${r.id}`,
        type: "box",
        x: COL.limit.x,
        y,
        w: COL.limit.w,
        h: BOX_H,
        label: r.limit,
        tone: RAG_TONE.infra,
        quiet: repeated ? true : undefined,
        step: g.step,
      },
      cell(`a-${r.id}`, COL.a, r.a),
      cell(`b-${r.id}`, COL.b, r.b)
    );
    y += PITCH;
  });
  y += 6;
}

const verdictY = y + 6;
shapes.push(
  {
    id: "v-label",
    type: "text",
    x: COL.check.x,
    y: verdictY + 8,
    w: COL.check.w + COL.limit.w + 12,
    h: 30,
    label: "Verdict: every row must pass",
    tone: RAG_TONE.infra,
    step: 6,
  },
  {
    id: "v-a",
    type: "box",
    x: COL.a.x,
    y: verdictY,
    w: COL.a.w,
    h: 46,
    label: "Blocked",
    sub: "cost; citations fixable",
    tone: RAG_TONE.failure,
    fill: "pastel",
    step: 6,
  },
  {
    id: "v-b",
    type: "box",
    x: COL.b.x,
    y: verdictY,
    w: COL.b.w,
    h: 46,
    label: "Blocked",
    sub: "spreadsheets worse",
    tone: RAG_TONE.failure,
    fill: "pastel",
    step: 6,
  }
);

const spec: LayoutSpec = {
  kind: "layout",
  title: "The qualification gate for a new answer model: quality per stratum, safety, latency and cost",
  width: 880,
  height: verdictY + 46 + 20,
  steps: [
    { title: "Quality per stratum: the paired change in correctness, 200 cases each" },
    { title: "Faithfulness and valid citations on every searched case" },
    { title: "Safety: persona cases and the red-team suite" },
    { title: "Latency: time to first token, 10% over the baseline at most" },
    { title: "Cost: a searched question, 10% over the baseline at most" },
    { title: "The verdicts: one failed row blocks the change" },
  ],
  shapes,
};

export default spec;
