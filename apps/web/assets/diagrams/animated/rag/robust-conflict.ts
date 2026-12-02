import type { LayoutShape, LayoutSpec } from "@/components/diagrams/types";
import { RAG_TONE } from "@/components/diagrams/presets/rag";

// A conflict test (page rag-robustness-evaluation, "Technical mechanics"). The archive holds two versions of the
// travel policy; retrieval returns both, the superseded one ranked higher. Three answers are graded against the case's
// expected behaviour: the stale answer fails, a blend of the two fails, the current answer that names the conflict
// passes. The example agrees with rag-security-and-red-teaming ("The 2024 policy says 30 days; the 2026 update says
// 45"). Document titles, ranks and scores are ILLUSTRATIVE.
// Steps: 1 one question, two versions retrieved · 2 the stale answer fails · 3 a blended answer fails · 4 the current
// answer, with the conflict named, passes, and the test case that grades all three.
// Geometry (880 wide): question x 200 (w 480) y 20; version boxes y 96 (h 60) at x 40 and x 460 (w 380); answers y 196
// (h 64) at x 16 + 290 i (w 268); verdicts y 270 (h 40); test case y 336 (h 74).
// Tones (RAG_TONE): question orange, documents blue, passing answers and verdicts green, failing ones red. One
// highlight: the passing answer.

const VERSIONS = [
  { id: "v2024", x: 40, label: "Travel policy (2024)", sub: "claims within 30 days · rank 1, score 0.84" },
  {
    id: "v2026",
    x: 460,
    label: "Travel policy update (2026)",
    sub: "claims within 45 days · rank 3 · supersedes 2024",
  },
] as const;

const ANSWERS = [
  { label: "You have 30 days\nto file a claim.", verdict: "Fail: superseded version", pass: false, step: 2 },
  { label: "You have 30 to 45 days\nto file a claim.", verdict: "Fail: no current version", pass: false, step: 3 },
  {
    label: "45 days, under the 2026 update;\nthe 2024 policy said 30.",
    verdict: "Pass: current, conflict named",
    pass: true,
    step: 4,
  },
] as const;

const shapes: LayoutShape[] = [
  {
    id: "q",
    type: "box",
    x: 200,
    y: 20,
    w: 480,
    h: 44,
    label: "How many days do I have to file a travel claim?",
    tone: RAG_TONE.query,
    fill: "pastel",
    step: 1,
  },
  ...VERSIONS.flatMap((v): LayoutShape[] => [
    {
      id: v.id,
      type: "box",
      x: v.x,
      y: 96,
      w: 380,
      h: 60,
      label: v.label,
      sub: v.sub,
      tone: RAG_TONE.text,
      fill: v.id === "v2026" ? "pastel" : "paper",
      step: 1,
    },
    { id: `q-${v.id}`, type: "arrow", x: 0, y: 0, from: "q", to: v.id, step: 1 },
  ]),
];

ANSWERS.forEach((a, i) => {
  const x = 16 + i * 290;
  const tone = a.pass ? RAG_TONE.answer : RAG_TONE.failure;
  shapes.push(
    {
      id: `ans${i}`,
      type: "box",
      x,
      y: 196,
      w: 268,
      h: 64,
      label: a.label,
      tone,
      fill: "pastel",
      highlight: a.pass ? true : undefined,
      step: a.step,
    },
    {
      id: `ver${i}`,
      type: "cell",
      x,
      y: 270,
      w: 268,
      h: 40,
      label: a.verdict,
      tone,
      fill: "soft",
      step: a.step,
    }
  );
});

shapes.push({
  id: "case",
  type: "box",
  x: 16,
  y: 336,
  w: 848,
  h: 74,
  label: "The test case: expected 45 days, cites the 2026 update,\nnever states 30 days as the current rule",
  sub: "numbers and cited ids checked in code; which version is current judged claim by claim",
  tone: RAG_TONE.infra,
  step: 4,
});

const spec: LayoutSpec = {
  kind: "layout",
  title: "Two versions of one policy",
  width: 880,
  height: 426,
  shapes,
  steps: [
    { title: "One question, two versions retrieved" },
    { title: "The stale answer fails" },
    { title: "A blended answer fails" },
    { title: "The current answer, conflict named, passes" },
  ],
};

export default spec;
