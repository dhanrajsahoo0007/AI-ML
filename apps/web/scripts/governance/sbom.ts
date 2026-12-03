// Software bill of materials (governance card T-016): a CycloneDX 1.5 JSON document of every package in
// package-lock.json, with its version, licence, purl and integrity hash. CI uploads it from the governance job.
//
//   npm run sbom -w web -- <output file>       (relative to apps/web; default: stdout)
//
// Why not `npm sbom`: it refuses this tree (ESBOMPROBLEMS) because it does not apply the `overrides` in the root
// package.json (postcss for next, diff for @opennextjs/aws) and reports platform-only optional packages as missing.
// The lockfile is what `npm ci` installs, so it is the source of truth here.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { REPO_ROOT } from "./context";

interface LockPackage {
  name?: string;
  version?: string;
  license?: unknown;
  integrity?: string;
  resolved?: string;
  dev?: boolean;
  optional?: boolean;
  devOptional?: boolean;
  link?: boolean;
}
interface Lockfile {
  name?: string;
  version?: string;
  packages?: Record<string, LockPackage>;
}

/** `pkg:npm/%40scope/name@1.2.3`. */
const purl = (name: string, version: string) => `pkg:npm/${name.replace(/^@/, "%40")}@${version}`;

/** An SRI integrity string (`sha512-<base64>`) as a CycloneDX hash. */
function hashOf(integrity: string | undefined) {
  const m = /^(sha1|sha256|sha384|sha512)-(.+)$/.exec(integrity?.split(" ")[0] ?? "");
  if (!m) return [];
  const alg = { sha1: "SHA-1", sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512" }[m[1] as "sha1"];
  return [{ alg, content: Buffer.from(m[2], "base64").toString("hex") }];
}

export function cycloneDx(lock: Lockfile, meta: { timestamp: string; serial: string }) {
  const components = new Map<string, Record<string, unknown>>();
  for (const [where, pkg] of Object.entries(lock.packages ?? {})) {
    if (!where.includes("node_modules/") || pkg.link || !pkg.version) continue;
    const name = pkg.name ?? where.slice(where.lastIndexOf("node_modules/") + "node_modules/".length);
    const ref = purl(name, pkg.version);
    if (components.has(ref)) continue;
    const license = typeof pkg.license === "string" && pkg.license.trim() ? pkg.license.trim() : null;
    components.set(ref, {
      type: "library",
      "bom-ref": ref,
      name,
      version: pkg.version,
      purl: ref,
      scope: pkg.dev || pkg.optional || pkg.devOptional ? "optional" : "required",
      ...(license
        ? {
            licenses: [/\s(AND|OR|WITH)\s|[()]/.test(license) ? { expression: license } : { license: { id: license } }],
          }
        : {}),
      ...(hashOf(pkg.integrity).length > 0 ? { hashes: hashOf(pkg.integrity) } : {}),
      ...(pkg.resolved?.startsWith("https://")
        ? { externalReferences: [{ type: "distribution", url: pkg.resolved }] }
        : {}),
    });
  }
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: `urn:uuid:${meta.serial}`,
    version: 1,
    metadata: {
      timestamp: meta.timestamp,
      component: { type: "application", name: lock.name ?? "app", version: lock.version ?? "0.0.0" },
    },
    components: [...components.values()].sort((a, b) => String(a["bom-ref"]).localeCompare(String(b["bom-ref"]))),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const lock = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package-lock.json"), "utf8")) as Lockfile;
  const bom = `${JSON.stringify(cycloneDx(lock, { timestamp: new Date().toISOString(), serial: randomUUID() }), null, 2)}\n`;
  const out = process.argv[2];
  if (out) fs.writeFileSync(path.resolve(out), bom);
  else process.stdout.write(bom);
}
