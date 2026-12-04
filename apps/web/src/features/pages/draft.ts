// A site page is a draft while any business value it uses is still a TODO in config/business.ts
// (`todoBusinessKeys()`). A draft page shows DRAFT_NOTICE at the top, is `noindex` and stays out of the sitemap;
// once every value it uses is filled, all three go away with no further change. Pure, so both states are
// unit-tested. The notice is true because G-ID-01 fails a release that turns the paywall on while a value is TODO.
import { business } from "@/config/business";
import { placeholderKeys } from "./placeholders";

/** What a draft page says at the top. Public wording: keep it plain and true to the code. */
export const DRAFT_NOTICE = `This page is a draft and is not yet in effect. ${business.BRAND} does not take payments yet.`;

/** Business keys that `source` (the whole MDX file, frontmatter included) uses and that are still TODO. */
export function draftKeys(source: string, todoKeys: readonly string[]): string[] {
  const todo = new Set(todoKeys);
  return placeholderKeys(source).filter((k) => todo.has(k));
}

/** Robots for a site page: a draft is never indexed (its links may still be followed); otherwise the default. */
export function draftRobots(draft: boolean) {
  return draft ? { index: false, follow: true } : undefined;
}
