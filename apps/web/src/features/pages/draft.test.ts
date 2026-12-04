import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAFT_NOTICE, draftKeys, draftRobots } from "./draft";

// A1 (governance hardening, 2026-12-04): a site page that uses a business value still marked TODO shows the draft
// notice, is noindex and stays out of the sitemap; with every value filled, all three disappear by themselves.

const LEGAL = ["legal/terms", "legal/privacy", "legal/refunds", "legal/copyright", "contact"];

describe("draftKeys / draftRobots", () => {
  it("lists only the TODO keys a page uses", () => {
    const source = "---\ntitle: {{BRAND}} terms\n---\nSold by {{SELLER_LEGAL_NAME}} on {{DOMAIN}}.";
    expect(draftKeys(source, ["SELLER_LEGAL_NAME", "PRICE_MONTHLY_USD"])).toEqual(["SELLER_LEGAL_NAME"]);
    expect(draftKeys(source, [])).toEqual([]);
  });

  it("noindex for a draft, default robots otherwise", () => {
    expect(draftRobots(true)).toEqual({ index: false, follow: true });
    expect(draftRobots(false)).toBeUndefined();
  });

  it("says the page is a draft, not in effect, and that no payments are taken", () => {
    expect(DRAFT_NOTICE).toMatch(/draft/);
    expect(DRAFT_NOTICE).toMatch(/not yet in effect/);
    expect(DRAFT_NOTICE).toMatch(/does not take payments yet/);
  });
});

/** Loads the pages feature and the sitemap with config/business.ts as it is, or with every TODO filled. */
async function load(state: "todo" | "filled") {
  vi.resetModules();
  vi.doMock("@/features/sections", () => ({ visibleSections: () => [], loadSection: vi.fn() }));
  if (state === "filled") {
    vi.doMock("@/config/business", async (importOriginal) => {
      const real = await importOriginal<typeof import("@/config/business")>();
      const business = Object.fromEntries(
        Object.entries(real.business).map(([k, v]) => [k, v.includes("TODO") ? `filled ${k}` : v])
      );
      return { ...real, business, todoBusinessKeys: () => [] };
    });
  }
  const pages = await import("./page-doc");
  const { SitePage } = await import("./site-page");
  const { default: sitemap } = await import("../../app/sitemap");
  return { ...pages, SitePage, sitemap };
}

afterEach(() => {
  vi.doUnmock("@/config/business");
  vi.doUnmock("@/features/sections");
  vi.resetModules();
});

describe("site pages while business values are TODO", () => {
  it("the legal pages and contact are drafts: notice, noindex, not in the sitemap", async () => {
    const { isDraftPage, loadPageDoc, pageMetadata, SitePage, sitemap } = await load("todo");
    const urls = (await sitemap()).map((e) => new URL(e.url).pathname);
    for (const slug of LEGAL) {
      expect(await isDraftPage(slug), slug).toBe(true);
      expect((await loadPageDoc(slug)).draft, slug).toBe(true);
      expect((await pageMetadata(slug)).robots, slug).toEqual({ index: false, follow: true });
      expect(urls, slug).not.toContain(`/${slug}`);
    }
    const html = renderToStaticMarkup(await SitePage({ slug: "legal/terms", crumb: "Legal" }));
    expect(html).toContain("data-draft-notice");
    expect(html).toContain(DRAFT_NOTICE);
    expect(html.indexOf("data-draft-notice")).toBeLessThan(html.indexOf("<h1"));
  });

  it("a page that uses no TODO value is not a draft", async () => {
    const { isDraftPage, pageMetadata, SitePage, sitemap } = await load("todo");
    expect(await isDraftPage("legal/attributions")).toBe(false);
    expect((await pageMetadata("legal/attributions")).robots).toBeUndefined();
    expect((await sitemap()).map((e) => new URL(e.url).pathname)).toContain("/legal/attributions");
    const html = renderToStaticMarkup(await SitePage({ slug: "legal/attributions", crumb: "Legal" }));
    expect(html).not.toContain("data-draft-notice");
  });
});

describe("site pages once every business value is filled", () => {
  it("no notice, indexable, listed in the sitemap", async () => {
    const { isDraftPage, pageMetadata, SitePage, sitemap } = await load("filled");
    const urls = (await sitemap()).map((e) => new URL(e.url).pathname);
    for (const slug of LEGAL) {
      expect(await isDraftPage(slug), slug).toBe(false);
      expect((await pageMetadata(slug)).robots, slug).toBeUndefined();
      expect(urls, slug).toContain(`/${slug}`);
    }
    const html = renderToStaticMarkup(await SitePage({ slug: "legal/terms", crumb: "Legal" }));
    expect(html).not.toContain("data-draft-notice");
    expect(html).not.toContain("[TODO:");
  });
});
