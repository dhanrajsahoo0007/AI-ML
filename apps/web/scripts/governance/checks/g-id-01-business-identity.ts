// G-ID-01: business identity values (src/config/business.ts) that are still TODO, or a domain that is still the
// reserved `.example` placeholder. A warning while nothing is sold or mailed; an error in release mode once the
// paywall or the newsletter is on in production, because those publish the values to customers.
import { escapeRegExp, finding, lineOf, type Check, type Context } from "../types";

const BUSINESS_FILE = "apps/web/src/config/business.ts";

/** What is on in production that makes unfilled business values a release blocker; empty when nothing is. */
function liveInProduction(ctx: Context): string[] {
  const live: string[] = [];
  if (ctx.features().paywall?.production === "on") live.push("the paywall (features.yaml paywall.production)");
  const newsletter = ctx.sections().find((s) => s.kind === "newsletter");
  if (newsletter && newsletter.release.production === "on") {
    live.push(`the newsletter (sections.yaml ${newsletter.key} release.production)`);
  }
  return live;
}

const check: Check = {
  id: "G-ID-01",
  area: "identity",
  title: "Business identity filled before selling or mailing",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const keys = ctx.todoBusinessKeys().map((key) => ({ key, why: "is still a TODO value" }));
    const domain = ctx.business.DOMAIN;
    if (domain !== undefined && domain.endsWith(".example") && !keys.some((k) => k.key === "DOMAIN")) {
      keys.push({ key: "DOMAIN", why: `is the reserved placeholder ${domain}` });
    }
    if (keys.length === 0) return [];

    const live = ctx.mode === "release" ? liveInProduction(ctx) : [];
    const blocking = live.length > 0;
    const source = ctx.read(BUSINESS_FILE);
    return keys.map(({ key, why }) =>
      finding(check, {
        key: `business/${key}`,
        severity: blocking ? "error" : "warn",
        file: BUSINESS_FILE,
        line: lineOf(source, new RegExp(`^\\s*(const\\s+)?${escapeRegExp(key)}\\s*[:=]`)),
        message: `business.${key} ${why}${blocking ? `, and ${live.join(" and ")} is on in production` : ""}`,
        fix: `Fill ${key} in ${BUSINESS_FILE} (owner task O-5)${blocking ? ", or keep the switch off in production" : ""}`,
      })
    );
  },
};

export default check;
