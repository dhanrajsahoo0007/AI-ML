/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS config file read by the tool */
// Lighthouse CI budgets (plan §6): `/`, a section hub, the heaviest diagram article and an interview subsection,
// mobile emulation with Lighthouse's default simulated throttling, 5 runs each, asserted on the median run (shared CI
// runners swing TBT by 5× between runs of the same build; three runs left the median on a single noisy sample).
// Run after `npm run build` with `npm run lighthouse -w web`. It serves the build with `next start` (static
// export isn't possible, so `staticDistDir` doesn't apply).
//
// Results stay local: written to test-results/lighthouse/ (CI uploads that folder as a workflow artifact). No
// Lighthouse server and no temporary public storage. The npm script runs lhci from test-results/ so its working
// folder (.lighthouseci/) lands there too, outside git.
const path = require("node:path");

const webDir = __dirname;
const PORT = Number(process.env.LHCI_PORT ?? 3200);
const base = `http://127.0.0.1:${PORT}`;

// Keep in step with tests/e2e/support/templates.ts.
const PAGES = [
  "/",
  "/system-design",
  "/ai-system-design/genai-system-design/transformer-architecture",
  "/interviews/rag/rag-fundamentals",
];

const median = (level, option) => [level, { ...option, aggregationMethod: "median" }];

// One page has its own total-blocking-time budget (owner decision, 2026-12-04; governance risk R-14). The
// Transformer article lays out about 5,700 elements, most of them in 15 diagrams below the fold, and measures about
// 218 ms on CI runners. Two attempts to cut that without removing content (content-visibility, per-diagram hydration
// boundaries) made it worse. Every other page keeps 150 ms. Lower this again if the page is split or its diagram
// markup is trimmed; do not add pages here without an owner decision.
const HEAVY_DIAGRAM_PAGE = "/ai-system-design/genai-system-design/transformer-architecture";
const TBT_BUDGET_MS = 150;
const HEAVY_DIAGRAM_PAGE_TBT_BUDGET_MS = 250;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const heavyPattern = `${escapeRegExp(HEAVY_DIAGRAM_PAGE)}$`;

const assertionsWith = (tbtBudgetMs) => ({
  "largest-contentful-paint": median("error", { maxNumericValue: 2000 }),
  "total-blocking-time": median("error", { maxNumericValue: tbtBudgetMs }),
  "cumulative-layout-shift": median("error", { maxNumericValue: 0.05 }),
  "categories:performance": median("warn", { minScore: 0.95 }),
});

module.exports = {
  ci: {
    collect: {
      startServerCommand: `npx next start ${JSON.stringify(webDir)} -p ${PORT}`,
      startServerReadyPattern: "Ready in",
      startServerReadyTimeout: 60_000,
      url: PAGES.map((p) => `${base}${p}`),
      numberOfRuns: 5,
      settings: {
        formFactor: "mobile",
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
        chromeFlags: "--headless=new --no-sandbox",
      },
    },
    assert: {
      // Each URL matches exactly one entry: the heavy diagram page, or everything else.
      assertMatrix: [
        { matchingUrlPattern: `^(?!.*${heavyPattern}).*$`, assertions: assertionsWith(TBT_BUDGET_MS) },
        { matchingUrlPattern: heavyPattern, assertions: assertionsWith(HEAVY_DIAGRAM_PAGE_TBT_BUDGET_MS) },
      ],
    },
    upload: {
      target: "filesystem",
      outputDir: path.join(webDir, "test-results", "lighthouse"),
    },
  },
};
