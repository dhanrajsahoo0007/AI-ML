import { expect, type Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page. Before that, server HTML is on screen but has no event handlers: a
 * click or drag lands on it and is lost, and the test then waits for a change that never comes.
 *
 * The signal: the copy-protection island in the root layout (features/content-protection) sets `data-print-notice`
 * on <body> in an effect, and React runs effects only once the root it belongs to has hydrated.
 *
 * Hydration is a precondition here, not a measurement (Lighthouse budgets page speed), so the wait is longer than
 * the 5 s assertion default: a long page in a cold browser on a busy CI runner can take longer than that. In
 * CI, Firefox polled <body> only twice in 5 s on /interviews/llm-foundations (9,400 elements) while it hydrated.
 */
export async function waitForHydration(page: Page) {
  await expect(page.locator("body")).toHaveAttribute("data-print-notice", /Read it at/, { timeout: 15_000 });
}
