import { z } from "zod";

// Props schema for <SpotTheFlag>. Server only (spot-the-flag.tsx validates MDX props when the article renders);
// the island imports spot-the-flag-model.ts, which has no zod and spells out the parsed sentence as FlagSentence
// (spot-the-flag.tsx passes the parsed sentences to the island, so tsc checks that they fit).

const sentenceSchema = z
  .object({
    text: z.string().min(1),
    /** Set on a red flag: why this sentence costs the candidate. */
    flag: z.string().min(1).optional(),
    /** Optional, on a sentence that is fine: why it is fine. Shown when the reader flags it by mistake. */
    note: z.string().min(1).optional(),
  })
  .strict()
  .refine((s) => !(s.flag && s.note), { message: "give a sentence `flag` or `note`, not both" });

export const spotTheFlagSchema = z
  .object({
    title: z.string().min(1).optional(),
    /** The interviewer's question the answer replies to. */
    prompt: z.string().min(1),
    sentences: z.array(sentenceSchema).min(3).max(12),
  })
  .strict()
  .refine((p) => p.sentences.some((s) => s.flag), { message: "sentences: at least one needs a `flag`" })
  .refine((p) => p.sentences.some((s) => !s.flag), { message: "sentences: at least one must be fine (no `flag`)" });
