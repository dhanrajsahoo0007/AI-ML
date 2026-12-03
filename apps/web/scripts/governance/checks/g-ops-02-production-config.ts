// G-OPS-02: the production Worker configuration turns on nothing meant for tests or debugging. In
// apps/web/wrangler.jsonc, `env.production.vars` must set APP_ENV to "production" and must not set
// ENABLE_TEST_LOGIN, TEST_LOGIN_KEY or any variable whose name contains DEBUG.
import { parseJsonc } from "../text";
import { finding, lineOf, type Check, type Finding } from "../types";

const FORBIDDEN = /^(ENABLE_TEST_LOGIN|TEST_LOGIN_KEY)$|DEBUG/i;

const check: Check = {
  id: "G-OPS-02",
  area: "ops",
  title: "No test-login or debug flags in the production Worker config",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const file = `${ctx.appDir}/wrangler.jsonc`;
    const source = ctx.read(file);
    if (source === null) return [];
    const config = parseJsonc(source) as { env?: Record<string, { vars?: Record<string, unknown> }> };
    const production = config.env?.production;
    const at = lineOf(source, /^\s*"production"\s*:/);
    const findings: Finding[] = [];
    if (!production) {
      return [
        finding(check, {
          key: "no-production-env",
          file,
          message: `${file} has no env.production`,
          fix: "Restore the production environment (deploy.yml deploys with --env production)",
        }),
      ];
    }
    const vars = production.vars ?? {};
    if (vars.APP_ENV !== "production") {
      findings.push(
        finding(check, {
          key: "app-env",
          file,
          line: at,
          message: `env.production.vars.APP_ENV is ${JSON.stringify(vars.APP_ENV)}, not "production"`,
          fix: 'Set "vars": { "APP_ENV": "production" } in env.production',
        })
      );
    }
    for (const name of Object.keys(vars).filter((n) => FORBIDDEN.test(n))) {
      findings.push(
        finding(check, {
          key: `var/${name}`,
          file,
          line: at,
          message: `env.production.vars sets ${name}, a test or debug switch`,
          fix: `Remove ${name} from env.production; test-login and debug switches exist only outside production`,
        })
      );
    }
    return findings;
  },
};

export default check;
