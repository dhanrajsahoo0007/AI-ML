import { z } from "zod";
import type { ChoiceDrill } from "./choice-drill-model";

// Props schemas for <GuessTheLevel> and <WhichPrinciple>, and their mapping to the drill the island shows. Server
// only (choice-drill.tsx validates MDX props when the article renders); the island imports choice-drill-model.ts,
// which has no zod.

const text = z.string().min(1);
const unique = (list: string[]) => new Set(list).size === list.length;

export const guessTheLevelSchema = z
  .object({
    title: text.optional(),
    /** The interviewer's question every answer replies to. */
    prompt: text,
    /** The levels to choose from, lowest first, e.g. ["Mid", "Senior", "Staff"]. */
    levels: z.array(text).min(2).max(5).refine(unique, { message: "levels must be different" }),
    answers: z
      .array(z.object({ text, level: text, why: text }).strict())
      .min(1)
      .max(5),
  })
  .strict()
  .refine((p) => p.answers.every((a) => p.levels.includes(a.level)), {
    message: "answers: every `level` must be one of `levels`",
  });

export const whichPrincipleSchema = z
  .object({
    title: text.optional(),
    /** What to do, when the items are not interview questions (for example answers to sort into kinds). */
    instruction: text.optional(),
    /** The principles, values or focus areas to choose from. */
    principles: z.array(text).min(2).max(8).refine(unique, { message: "principles must be different" }),
    prompts: z
      .array(z.object({ text, principle: text, why: text }).strict())
      .min(2)
      .max(8),
  })
  .strict()
  .refine((p) => p.prompts.every((q) => p.principles.includes(q.principle)), {
    message: "prompts: every `principle` must be one of `principles`",
  });

export function levelDrill(p: z.output<typeof guessTheLevelSchema>): ChoiceDrill {
  return {
    title: p.title ?? "Guess the level",
    prompt: p.prompt,
    instruction:
      p.answers.length === 1
        ? "Read the answer. Which level does it show?"
        : "Read each answer. Which level does it show?",
    options: p.levels,
    items: p.answers.map((a) => ({ text: a.text, answer: p.levels.indexOf(a.level), why: a.why })),
  };
}

export function principleDrill(p: z.output<typeof whichPrincipleSchema>): ChoiceDrill {
  return {
    title: p.title ?? "Which principle is this?",
    instruction: p.instruction ?? "Read each question. Which one is the interviewer testing?",
    options: p.principles,
    items: p.prompts.map((q) => ({ text: q.text, answer: p.principles.indexOf(q.principle), why: q.why })),
  };
}
