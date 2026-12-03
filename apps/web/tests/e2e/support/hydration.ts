import { expect, type Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page. Before that, server HTML is on screen but has no event handlers: a
 * click or drag lands on it and is lost, and the test then waits for a change that never comes.
 *
 * The signal: the copy-protection island in the root layout (features/content-protection) sets `data-print-notice`
 * on <body> in an effect, and React runs effects only once the root it belongs to has hydrated.
 */
export async function waitForHydration(page: Page) {
  await expect(page.locator("body")).toHaveAttribute("data-print-notice", /Read it at/);
}
