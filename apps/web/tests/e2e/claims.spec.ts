import { expect, test, type Page } from "@playwright/test";
import { builtAppEnv, buildSections } from "./support/registry";

// @core claims the site makes about itself and about others (governance T-003, T-004):
//   - the plans on /pricing name only sections that are `on` in the build under test (CI runs this against a
//     preview-profile and a production-profile build; states come from content/sections.yaml, never from here);
//   - no outcome promise in the footer, and the trademark and non-affiliation notice on every page;
//   - company questions are described as publicly reported, never as what a company asks.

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

  test("company questions are described as publicly reported", async ({ page }) => {
    const directory = visible.find((s) => s.kind === "directory");
    test.skip(!directory, "no directory section is on in this build");
    await page.goto(directory!.href);
    const main = page.locator("main");
    await expect(main).toContainText(/publicly reported/i);
    await expect(main).not.toContainText(/Asked at|Asked in interviews/);
  });
});
