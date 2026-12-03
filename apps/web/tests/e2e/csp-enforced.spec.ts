import { expect, test, type Page } from "@playwright/test";
import { secureDocument } from "../../src/features/seo/document-csp";
import { freeArticles } from "./support/registry";

// @core Governance T-060: real pages under the ENFORCED document CSP, without 'unsafe-inline' in script-src.
// `next start` has no Worker, so this spec applies the Worker's document step itself (secureDocument from
// src/features/seo/document-csp.ts, the function apps/web/worker.mjs runs through csp.worker.ts) to every document
// response, then checks that the browser blocks nothing and the page hydrates, in light and dark.
// (upgrade-insecure-requests is left out here only because the test server is plain http.)

interface Seen {
  trusted: number;
  untrusted: string[];
}

async function enforceDocumentCsp(page: Page): Promise<Seen> {
  const seen: Seen = { trusted: 0, untrusted: [] };
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    const headers = response.headers();
    const policy = headers["content-security-policy-report-only"];
    if (!policy || !(headers["content-type"] ?? "").startsWith("text/html")) return route.fulfill({ response });
    const secured = await secureDocument(await response.text(), policy, {
      mode: "enforce",
      upgradeInsecureRequests: false,
    });
    seen.trusted += secured.trusted;
    seen.untrusted.push(...secured.untrusted.map((t) => t.content.slice(0, 120)));
    delete headers["content-security-policy-report-only"];
    delete headers["content-length"];
    await route.fulfill({
      response,
      body: secured.html,
      headers: { ...headers, [secured.header.key.toLowerCase()]: secured.header.value },
    });
  });
  return seen;
}

/** Every CSP violation (enforced ones included) and CSP console message from the first script on. */
async function watchCsp(page: Page) {
  const messages: string[] = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(msg.text())) messages.push(msg.text());
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__csp.push(
        `${e.violatedDirective} ${e.blockedURI} ${e.sample} @ ${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`
      );
    });
  });
  return async () => [...messages, ...(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp))];
}

function freeArticle(status: "outline" | "full"): string {
  const item = freeArticles().find((i) => (status === "outline" ? i.status === "outline" : i.status !== "outline"));
  if (!item) throw new Error(`the build has no free ${status} article in an \`on\` section`);
  return item.href;
}

const PAGES: Record<string, () => string> = {
  home: () => "/",
  "a free outline article": () => freeArticle("outline"),
  "a free full article": () => freeArticle("full"),
  "a premium article (preview)": () => "/system-design/databases/b-trees",
  "a question page": () => "/interviews/safety-security/hallucination",
  companies: () => "/companies",
  // Rendered per request: React's streaming runtime ($RC, $RT) and Next's icon script.
  "sign-in (dynamic)": () => "/sign-in",
};

const THEMES = {
  light: { colorScheme: "light", saved: null },
  "dark (system)": { colorScheme: "dark", saved: null },
  "dark (saved choice)": { colorScheme: "light", saved: "dark" },
} as const;

test.describe("enforced document CSP @core", () => {
  for (const [name, path] of Object.entries(PAGES)) {
    for (const [themeName, theme] of Object.entries(THEMES)) {
      test(`${name}, ${themeName}: nothing blocked, page hydrates`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme.colorScheme });
        if (theme.saved) await page.addInitScript((t) => localStorage.setItem("theme", t), theme.saved);
        const violations = await watchCsp(page);
        const seen = await enforceDocumentCsp(page);
        const response = await page.goto(path());
        expect(response?.status()).toBe(200);
        expect(response?.headers()["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
        expect(response?.headers()["content-security-policy"]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
        // The copy-protection island sets this once hydrated, so the page's JavaScript ran.
        await expect(page.locator("body")).toHaveAttribute("data-print-notice", /Read it at/);
        await page.waitForLoadState("networkidle");
        if (theme.colorScheme === "dark" || theme.saved) await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
        expect(seen.untrusted).toEqual([]);
        expect(seen.trusted).toBeGreaterThan(2);
        expect(await violations()).toEqual([]);
      });
    }
  }

  test("client-side navigation keeps working under the policy", async ({ page }) => {
    const violations = await watchCsp(page);
    await enforceDocumentCsp(page);
    await page.goto("/system-design");
    const link = page.locator('main a[href^="/system-design/"]').first();
    const href = await link.getAttribute("href");
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    expect(await violations()).toEqual([]);
  });

  test("an injected inline script is blocked", async ({ page }) => {
    const violations = await watchCsp(page);
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      const response = await route.fetch();
      const headers = response.headers();
      const html = (await response.text()).replace("</body>", "<script>window.__injected = true</script></body>");
      const secured = await secureDocument(html, headers["content-security-policy-report-only"]!, {
        mode: "enforce",
        upgradeInsecureRequests: false,
      });
      delete headers["content-security-policy-report-only"];
      delete headers["content-length"];
      await route.fulfill({
        response,
        body: secured.html,
        headers: { ...headers, "content-security-policy": secured.header.value },
      });
    });
    await page.goto("/");
    expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected)).toBeUndefined();
    expect((await violations()).some((v) => /script-src/.test(v))).toBe(true);
  });
});
