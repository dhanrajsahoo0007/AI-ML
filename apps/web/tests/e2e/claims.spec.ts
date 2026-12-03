import { expect, test, type Page } from "@playwright/test";
import { waitForHydration } from "./support/hydration";
import { builtAppEnv, buildSections } from "./support/registry";

// @core claims the site makes about itself and about others (governance T-003, T-004):
//   - the plans on /pricing name only sections that are `on` in the build under test (CI runs this against a
//     preview-profile and a production-profile build; states come from content/sections.yaml, never from here);
//   - no outcome promise in the footer, and the trademark and non-affiliation notice on every page;
//   - company tags say "Reported at" only with a source; our own questions are "Practice for" / "Selected for"
//     (src/lib/company-tags.ts, check G-IP-04), never what a company asks.

const env = builtAppEnv();
const sections = buildSections(env);
const visible = sections.filter((s) => s.state === "on");
const notOn = sections.filter((s) => s.state !== "on");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A section's name as whole words, in any letter case. */
const nameRe = (name: string) => new RegExp(`(?<![\\w-])${escapeRe(name)}(?![\\w-])`, "i");

/** The footer a visitor sees (content layouts render their own and hide the root one, so two can be in the DOM). */
const visibleFooter = (page: Page) => page.locator("footer").filter({ visible: true });

test.describe(`claims, APP_ENV=${env} @core`, () => {
  test("pricing names no section that is not on in this build", async ({ page }) => {
    await page.goto("/pricing");
    // The pricing page's own copy: plans, regional note and FAQ (not the header or footer navigation).
    const copy = await page.locator('[data-copy-ok="page"]').innerText();
    const onNames = new Set(visible.flatMap((s) => [s.label, s.shortLabel]));
    for (const s of notOn) {
      for (const name of [s.label, s.shortLabel]) {
        if (!name || onNames.has(name)) continue;
        expect(copy, `"${name}" (${s.key} is ${s.state} in ${env})`).not.toMatch(nameRe(name));
      }
    }
    // The Pro plan names the premium article sections that are on, straight from the registry.
    const pro = await page.locator("section[data-price-tier]").innerText();
    for (const s of visible.filter((s) => s.kind === "docs" && s.access?.default === "premium")) {
      expect(pro, s.key).toContain(s.label);
    }
    expect(copy).not.toMatch(/every month/i);
  });

  const pages = ["/", "/pricing", "/legal/terms", ...visible.slice(0, 2).map((s) => s.href)];
  for (const path of pages) {
    test(`footer on ${path}: trademark notice, no outcome promise`, async ({ page }) => {
      await page.goto(path);
      const footer = visibleFooter(page);
      await expect(footer).toHaveCount(1);
      await expect(footer.getByTestId("trademark-notice")).toHaveText(
        /^Product and company names are trademarks of their respective owners\. \S+ is not affiliated with, sponsored by or endorsed by any company named on this site\.$/
      );
      await expect(footer).not.toContainText(/job-ready/i);
    });
  }

  test("home does not say what companies ask", async ({ page }) => {
    await page.goto("/");
    const main = page.locator("main");
    await expect(main).not.toContainText(/companies ask|companies that ask|reported to ask/i);
    await expect(main).not.toContainText(/job-ready/i);
  });

  test("company questions are split into reported and selected, and never said to be asked", async ({ page }) => {
    const directory = visible.find((s) => s.kind === "directory");
    test.skip(!directory, "no directory section is on in this build");
    await page.goto(directory!.href);
    const main = page.locator("main");
    // The lists are rendered in the browser (CompanyExplorer reads ?company= with useSearchParams, so its Suspense
    // boundary is client-rendered), after the page has hydrated and React has rendered the whole question payload
    // (~2.3 MB of RSC on /companies). In the Linux Playwright image that took 3.7 s after load, 10 s at 4x CPU
    // throttling, so the 5 s default failed on CI runners. Like waitForHydration, this is a precondition, not a
    // speed check; until the lists exist the wording assertions below would pass on an empty page.
    await waitForHydration(page);
    const representative = main.locator('[data-company-list="representative"]');
    await expect(representative).toBeVisible({ timeout: 15_000 });
    await expect(main.locator('[data-company-list="reported"]')).toContainText("Reported at a named company");
    await expect(representative).toContainText("Selected for company interviews");
    await expect(main).not.toContainText(/Asked at|Asked in interviews|publicly reported to ask/);
    // A representative tag is never labelled as reported.
    const practice = main.locator('span[data-company-basis="representative"]');
    if ((await practice.count()) > 0) {
      await expect(practice.first()).toHaveText("Practice for");
    }
  });
});
