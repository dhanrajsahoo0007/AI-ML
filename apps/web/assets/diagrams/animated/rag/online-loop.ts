import type { DiagramSpec } from "@/components/diagrams/types";
import { fmt, RAG_TONE } from "@/components/diagrams/presets/rag";
import { SCALE_COST, SCALE_TRAFFIC } from "@/components/diagrams/presets/rag-scale";

// The online feedback loop at the archive's traffic (page rag-online-evaluation-and-feedback, "Architecture"). Answers
// and user signals land in a trace log that keeps the asker's access scope and expires; personal data is redacted
// before anyone reads; a stratified sampler picks what the judge scores; the lowest scores and the targeted signals go
// to people; their labels go to the fix each failure needs: a golden question, a content-gap report for document
// owners, or the judge's calibration set. A drift monitor reads the same log.
//
// Steps (seven): 1 serve and log with the access scope · 2 redact personal data · 3 the stratified sampler · 4 the LLM
// judge · 5 the review queue, whose labels calibrate the judge · 6 labels leave the queue: golden set, content gaps,
// owners · 7 the drift monitor reads the log and feeds new topics to the gap report.
//
// Numbers (traffic and judge price from presets/rag-scale.ts):
// - Questions a day SCALE_TRAFFIC.perDay = 1,000,000. Judge price per answer = SCALE_COST.judgePerDay ÷
//   SCALE_COST.judgedPerDay = 65.3 ÷ 10,000 = 0.00653 USD.
// - Sample (ILLUSTRATIVE strata): random 1% = SCALE_COST.judgedPerDay = 10,000; targeted: every thumbs-down 6,000,
//   every problem report 1,000, 10% of abstentions (28,000 a day = 700,000 searched × 4%, the rate the agentic-rag
//   page works out) = 2,800, 5% of re-asks (60,000) = 3,000, 20% of escalations (15,000) = 3,000. Targeted 15,800;
//   total 25,800 a day; judging 25,800 × 0.00653 = 168.5 USD a day.
// - Review (ILLUSTRATIVE): 3 reviewers × 6 hours × 30 items an hour = 540 items a day.
// - Log retention 30 days (ILLUSTRATIVE).
// Signal rates are the illustrative ones of online-signals.ts. No external facts in this figure.
//
// Grid: columns x 90 | 265 | 440 | 615 | 790 (cards 150 wide, 25 px gaps); rows y 70 (serving), 220 (judging and
// review), 370 (where labels go). The judge → review edge carries no label (25 px gap); the calibrate edge dips to y 290. Tones: the RAG service and the judge green, the trace log violet (a store), the
// golden set orange (questions), content gaps blue (documents); redaction, sampler, review, owners and drift neutral.
// The review queue is the accent. No red: nothing fails here.

const X = [90, 265, 440, 615, 790] as const;
const ROW = { serve: 70, judge: 220, out: 370 } as const;
const W = 150;

const perJudgment = SCALE_COST.judgePerDay / SCALE_COST.judgedPerDay; // 0.00653 USD
const TARGETED = { thumbsDown: 6_000, reports: 1_000, abstentions: 2_800, reasks: 3_000, escalations: 3_000 } as const;
const targeted = Object.values(TARGETED).reduce((s, n) => s + n, 0); // 15,800
const sampled = SCALE_COST.judgedPerDay + targeted; // 25,800
const judgeUsd = Math.round(sampled * perJudgment); // 168
const REVIEWED = 3 * 6 * 30; // 540
const RETENTION_DAYS = 30;

const spec: DiagramSpec = {
  title: "The online feedback loop: log, sample, judge, review, route",
  width: 880,
  height: 430,
  steps: [
    { title: "Serve, and log each answer with its signals and access scope" },
    { title: "Redact personal data before anyone reads" },
    { title: "Sample: a random 1% plus targeted signals" },
    { title: "An LLM judge scores the sample" },
    { title: "People review the lowest scores; their labels calibrate the judge" },
    { title: "Each label goes to its fix: golden set or document owners" },
    { title: "A drift monitor reads the same log" },
  ],
  zones: [],
  nodes: [
    {
      id: "users",
      label: "Users",
      sub: `${fmt(SCALE_TRAFFIC.perDay)} a day`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[0],
      y: ROW.serve,
      w: W,
    },
    {
      id: "rag",
      label: "RAG service",
      sub: "with citations",
      icon: "chat",
      tone: RAG_TONE.answer,
      fill: "pastel",
      x: X[1],
      y: ROW.serve,
      w: W,
    },
    {
      id: "log",
      label: "Trace log",
      sub: `scoped, ${RETENTION_DAYS} days`,
      icon: "log",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[2],
      y: ROW.serve,
      w: W,
    },
    {
      id: "redact",
      label: "Redact",
      sub: "personal data",
      icon: "shield",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 2,
      x: X[3],
      y: ROW.serve,
      w: W,
    },
    {
      id: "sampler",
      label: "Sampler",
      sub: "1% + targeted",
      icon: "dices",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 3,
      x: X[4],
      y: ROW.serve,
      w: W,
    },
    {
      id: "judge",
      label: "LLM judge",
      sub: `${judgeUsd} USD a day`,
      icon: "scale",
      tone: RAG_TONE.answer,
      fill: "pastel",
      step: 4,
      x: X[4],
      y: ROW.judge,
      w: W,
    },
    {
      id: "review",
      label: "Review queue",
      sub: `${REVIEWED} a day`,
      icon: "users",
      tone: RAG_TONE.infra,
      accent: true,
      step: 5,
      x: X[3],
      y: ROW.judge,
      w: W,
    },
    {
      id: "golden",
      label: "Golden set",
      sub: "new cases",
      icon: "file",
      tone: RAG_TONE.query,
      fill: "pastel",
      step: 6,
      x: X[3],
      y: ROW.out,
      w: W,
    },
    {
      id: "gaps",
      label: "Content gaps",
      sub: "by owner",
      icon: "search",
      tone: RAG_TONE.text,
      fill: "pastel",
      step: 6,
      x: X[2],
      y: ROW.out,
      w: W,
    },
    {
      id: "owners",
      label: "Owners",
      sub: "write or fix docs",
      icon: "users",
      tone: RAG_TONE.infra,
      step: 6,
      x: X[1],
      y: ROW.out,
      w: W,
    },
    {
      id: "drift",
      label: "Drift monitor",
      sub: "questions, docs",
      icon: "signal",
      tone: RAG_TONE.infra,
      fill: "soft",
      step: 7,
      x: X[2],
      y: ROW.judge,
      w: W,
    },
  ],
  edges: [
    { from: "users", to: "rag", packet: true },
    { from: "rag", to: "log", packet: true, delay: 0.5 },
    { from: "log", to: "redact", packet: true, delay: 1.0 },
    { from: "redact", to: "sampler", packet: true, delay: 1.5 },
    { from: "sampler", to: "judge", label: `${fmt(sampled)} a day`, packet: true, delay: 2.0 },
    { from: "judge", to: "review", packet: true, delay: 2.5 },
    { from: "review", to: "judge", label: "calibrate", dashed: true, via: [[702, 290]], labelAt: 0.5 },
    { from: "review", to: "golden", label: "failures", packet: true, delay: 3.0 },
    { from: "review", to: "gaps", label: "missing, stale", packet: true, delay: 3.0 },
    { from: "gaps", to: "owners", packet: true, delay: 3.5 },
    { from: "log", to: "drift", dashed: true },
    { from: "drift", to: "gaps", label: "new topics", dashed: true },
  ],
};

export default spec;
