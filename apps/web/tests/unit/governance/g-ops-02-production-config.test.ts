import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ops-02-production-config";
import { run, virtualContext } from "./helpers";

const FILE = "apps/web/wrangler.jsonc";
const config = (production: string) => `// Fixture
{
  "name": "app", /* block comment */
  "vars": { "APP_ENV": "local", "ENABLE_TEST_LOGIN": "1" },
  "env": {
    "preview": { "vars": { "APP_ENV": "preview", "TEST_LOGIN_KEY": "x" } },
    "production": ${production},
  },
}
`;

describe("G-OPS-02 production Worker config", () => {
  it("passes when production sets APP_ENV=production and no test or debug switch", async () => {
    const ctx = virtualContext({ [FILE]: config('{ "vars": { "APP_ENV": "production", "SITE": "https://a.b" } }') });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a wrong APP_ENV and for test-login and debug variables in production", async () => {
    const ctx = virtualContext({
      [FILE]: config(
        '{ "vars": { "APP_ENV": "staging", "ENABLE_TEST_LOGIN": "1", "TEST_LOGIN_KEY": "k", "SENTRY_DEBUG": "1" } }'
      ),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.line])).toEqual([
      ["app-env", 7],
      ["var/ENABLE_TEST_LOGIN", 7],
      ["var/TEST_LOGIN_KEY", 7],
      ["var/SENTRY_DEBUG", 7],
    ]);
  });
});
