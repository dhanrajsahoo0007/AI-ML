#!/usr/bin/env node
// Applies the zone's edge rules in this folder to Cloudflare (governance T-062). OWNER ONLY, with your own API
// token. Agents and CI never run it with --apply.
//
//   node cloudflare/apply.mjs                      dry run (the default): prints every API call it would make
//   node cloudflare/apply.mjs --apply              makes the calls (needs CLOUDFLARE_API_TOKEN)
//   options: --only waf|ratelimit|bots   --max-period <seconds>   --replace-foreign
//
// Environment: CLOUDFLARE_ZONE_ID (required), CLOUDFLARE_API_TOKEN (--apply only; Zone WAF: Edit and Bot
// Management: Edit, or Zone Settings: Edit, for this zone only), SMOKE_KEY (optional: fills the smoke-test skip
// rule; without it that rule is left out). Plain Node 22, no dependencies. See cloudflare/README.md.
//
// A rules PUT replaces the whole phase: with --apply the script first reads each phase and refuses to drop a rule
// whose ref does not start with "tts-" (one made in the dashboard) unless --replace-foreign is given.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OWN_REF = /^tts-/;

/** Reads the three JSON files of this folder. */
export function loadConfig(dir = HERE) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  return {
    waf: read("waf-custom-rules.json"),
    ratelimit: read("rate-limit-rules.json"),
    bots: read("bot-management.json"),
  };
}

/** A copy without the documentation keys (every key starting with `x-`, at any depth). */
export function stripDocs(value) {
  if (Array.isArray(value)) return value.map(stripDocs);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !k.startsWith("x-"))
        .map(([k, v]) => [k, stripDocs(v)])
    );
  }
  return value;
}

/**
 * A rate-limit rule fitted to a plan whose longest counting period is `maxPeriod` seconds: the same rate over the
 * shorter window (rounded up, at least 1), and a mitigation timeout no longer than the plan allows either.
 */
export function fitPeriod(rule, maxPeriod) {
  const rl = rule.ratelimit;
  if (!rl || !maxPeriod || rl.period <= maxPeriod) return rule;
  const requests = Math.max(1, Math.ceil((rl.requests_per_period * maxPeriod) / rl.period));
  return {
    ...rule,
    ratelimit: {
      ...rl,
      period: maxPeriod,
      requests_per_period: requests,
      mitigation_timeout: Math.min(rl.mitigation_timeout, maxPeriod),
    },
  };
}

/** Fills `{{SMOKE_KEY}}`; a rule that needs it is dropped when it is not set. */
function withSmokeKey(rules, smokeKey) {
  return rules.flatMap((rule) => {
    if (!rule.expression.includes("{{SMOKE_KEY}}")) return [rule];
    if (!smokeKey) return [];
    if (!/^[A-Za-z0-9_-]{32,}$/.test(smokeKey)) {
      throw new Error("SMOKE_KEY must be at least 32 letters, digits, - or _ (it is placed in a rule expression)");
    }
    return [{ ...rule, expression: rule.expression.replaceAll("{{SMOKE_KEY}}", smokeKey) }];
  });
}

/**
 * The API calls, in order: { method, path, body, phase? }. `only` limits them to one of waf | ratelimit | bots.
 */
export function buildCalls(config, { zoneId, smokeKey, maxPeriod, only } = {}) {
  if (!zoneId) throw new Error("CLOUDFLARE_ZONE_ID is not set");
  const zone = `/zones/${zoneId}`;
  const calls = [];
  const phaseCall = (ruleset, rules) => ({
    method: "PUT",
    path: `${zone}/rulesets/phases/${ruleset.phase}/entrypoint`,
    phase: ruleset.phase,
    body: { rules: rules.map(stripDocs) },
  });
  if (!only || only === "waf") calls.push(phaseCall(config.waf, withSmokeKey(config.waf.rules, smokeKey)));
  if (!only || only === "ratelimit") {
    calls.push(
      phaseCall(
        config.ratelimit,
        config.ratelimit.rules.map((r) => fitPeriod(r, maxPeriod))
      )
    );
  }
  if (!only || only === "bots") {
    calls.push({ method: "PUT", path: `${zone}/bot_management`, body: stripDocs(config.bots.settings) });
  }
  return calls;
}

/** For printing: the smoke key never appears in output. */
export function redact(text, smokeKey) {
  return smokeKey ? text.replaceAll(smokeKey, "<SMOKE_KEY>") : text;
}

export function parseArgs(argv) {
  const args = { apply: false, only: undefined, maxPeriod: undefined, replaceForeign: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") args.apply = true;
    else if (a === "--replace-foreign") args.replaceForeign = true;
    else if (a === "--only") args.only = argv[++i];
    else if (a === "--max-period") args.maxPeriod = Number(argv[++i]);
    else throw new Error(`unknown argument: ${a}`);
  }
  if (args.only && !["waf", "ratelimit", "bots"].includes(args.only)) throw new Error("--only waf|ratelimit|bots");
  if (args.maxPeriod !== undefined && !(args.maxPeriod >= 10)) throw new Error("--max-period needs seconds (>= 10)");
  return args;
}

async function cloudflare(method, apiPath, token, body) {
  const res = await fetch(`${API}${apiPath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`${method} ${apiPath}: HTTP ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  }
  return json.result;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const smokeKey = process.env.SMOKE_KEY || undefined;
  const calls = buildCalls(loadConfig(), {
    zoneId: process.env.CLOUDFLARE_ZONE_ID,
    smokeKey,
    maxPeriod: args.maxPeriod,
    only: args.only,
  });
  if (!smokeKey && (!args.only || args.only === "waf")) {
    console.log("note: SMOKE_KEY is not set, so the rule tts-smoke-tests-skip is left out.\n");
  }
  for (const call of calls) {
    console.log(`${call.method} ${API}${call.path}`);
    console.log(redact(JSON.stringify(call.body, null, 2), smokeKey));
    console.log();
  }
  if (!args.apply) {
    console.log("Dry run: nothing was sent. Re-run with --apply to make these calls.");
    return;
  }
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is not set");
  for (const call of calls) {
    if (call.phase) {
      let current = [];
      try {
        current = (await cloudflare("GET", call.path, token))?.rules ?? [];
      } catch (e) {
        if (!String(e).includes("HTTP 404")) throw e; // no entrypoint yet: nothing to replace
      }
      const foreign = current.filter((r) => !OWN_REF.test(r.ref ?? ""));
      if (foreign.length > 0 && !args.replaceForeign) {
        throw new Error(
          `${call.phase} has ${foreign.length} rule(s) not made by this script (${foreign
            .map((r) => r.description || r.id)
            .join("; ")}). Copy them into the JSON with a tts- ref, or re-run with --replace-foreign to drop them.`
        );
      }
      console.log(`${call.phase}: replacing ${current.length} rule(s) with ${call.body.rules.length}`);
    }
    await cloudflare(call.method, call.path, token, call.body);
    console.log(`done: ${call.method} ${call.path}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(String(err instanceof Error ? err.message : err));
    process.exit(1);
  });
}
