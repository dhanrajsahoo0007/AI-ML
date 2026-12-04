// Data and pure helpers for the two pick-one exercises that share an island:
// <GuessTheLevel> (read an answer, pick the level it shows) and <WhichPrinciple> (read a prompt, pick the
// principle it tests). Both become a list of items, each answered from one shared set of options.
//
// Loaded in the browser by choice-drill.client.tsx, so it imports nothing at runtime: zod must stay out of the
// browser (tests/unit/client-no-zod.test.ts). The props schemas and the mapping to a drill are in
// choice-drill-schema.ts, used only by the server wrappers in choice-drill.tsx.

export interface DrillItem {
  text: string;
  /** The right option, by index into the options. */
  answer: number;
  /** Why that option is right. */
  why: string;
}

export interface ChoiceDrill {
  title: string;
  /** The interviewer's question the items reply to, when they share one. */
  prompt?: string;
  /** What to do, shown under the title. */
  instruction: string;
  options: string[];
  items: DrillItem[];
}

/** How many items were answered correctly. `picks[i]` is the option chosen for item i, or undefined. */
export function scoreDrill(items: readonly DrillItem[], picks: readonly (number | undefined)[]): number {
  return items.reduce((n, item, i) => n + (picks[i] === item.answer ? 1 : 0), 0);
}

/** One line on the result. */
export function drillSummary(right: number, total: number): string {
  if (total === 1) return right === 1 ? "Correct." : "Not this time. The reason is above.";
  if (right === total) return `${right} of ${total}. All correct.`;
  return `${right} of ${total} correct. The reasons are above.`;
}
