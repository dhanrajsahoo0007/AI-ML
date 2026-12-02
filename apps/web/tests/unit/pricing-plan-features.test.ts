import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { planFeatures, type PlanFeature } from "@/app/pricing/plan-features";
import { APP_ENVS, type AppEnv, type SectionDef } from "@/features/sections";
import { parseRegistry, REGISTRY_FILE, resolveSections } from "@/features/sections/registry";

// The plans on /pricing must not advertise a section visitors can't open. Section states are read from
// content/sections.yaml for each environment, so nothing here names a section.

const entries = parseRegistry(fs.readFileSync(REGISTRY_FILE, "utf8"));
const sectionsFor = (env: AppEnv) => resolveSections(entries, env);
const textOf = (features: PlanFeature[]) => features.map((f) => [f.strong, f.text].filter(Boolean).join(" "));
const copyFor = (sections: SectionDef[]) => {
  const { free, pro } = planFeatures(sections);
  return [...textOf(free), ...textOf(pro)].join("\n");
};
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** True when `name` appears in `copy` as whole words, in any letter case. */
const names = (copy: string, name: string) => new RegExp(`(?<![\\w-])${escapeRe(name)}(?![\\w-])`, "i").test(copy);

describe("pricing plan features", () => {
  for (const env of APP_ENVS) {
    it(`names no section that is not on in the ${env} profile`, () => {
      const sections = sectionsFor(env);
      const copy = copyFor(sections);
      const onNames = new Set(sections.filter((s) => s.state === "on").flatMap((s) => [s.label, s.shortLabel]));
      for (const s of sections.filter((s) => s.state !== "on")) {
        for (const name of [s.label, s.shortLabel]) {
          // A name shared with an `on` section is not this section's.
          if (!name || onNames.has(name)) continue;
          expect(names(copy, name), `${env}: "${name}" (${s.key} is ${s.state})`).toBe(false);
        }
      }
    });
  }

  it("the production profile has a section that is not on, so the check above is not empty", () => {
    expect(sectionsFor("production").some((s) => s.state !== "on")).toBe(true);
  });

  it("names every premium article section that is on, and only in the Pro plan", () => {
    const sections = sectionsFor("production");
    const { free, pro } = planFeatures(sections);
    const premium = sections.filter((s) => s.state === "on" && s.kind === "docs" && s.access?.default === "premium");
    expect(premium.length).toBeGreaterThan(0);
    for (const s of premium) {
      expect(textOf(pro)[0]).toContain(s.label);
      expect(textOf(free).join("\n")).not.toContain(s.label);
    }
  });

  it("drops a section's bullets when it leaves `on`, and never lists an empty set of names", () => {
    const all = sectionsFor("local");
    const none = all.map((s) => ({ ...s, state: "off" as const }));
    const { free, pro } = planFeatures(none);
    expect(textOf(pro)[0]).toBe("Every deep-dive");
    for (const s of all) expect(names(copyFor(none), s.label), s.label).toBe(false);
    // With the question bank and the directory off, the bullets that depend on them go too.
    const withBoth = planFeatures(all);
    expect(withBoth.free.length).toBeGreaterThan(free.length);
    expect(withBoth.pro.length).toBeGreaterThan(pro.length);
    expect(copyFor(none)).not.toMatch(/interview answer|company question/i);
  });

  it("joins the names as a list without a comma before 'and'", () => {
    const docs = (label: string): Pick<SectionDef, "kind" | "label" | "state" | "access"> => ({
      kind: "docs",
      label,
      state: "on",
      access: { default: "premium" },
    });
    const first = (labels: string[]) => textOf(planFeatures(labels.map(docs)).pro)[0];
    expect(first(["A"])).toBe("Every deep-dive in A");
    expect(first(["A", "B"])).toBe("Every deep-dive in A and B");
    expect(first(["A", "B", "C"])).toBe("Every deep-dive in A, B and C");
  });

  it("makes no recurring or outcome promise", () => {
    const copy = copyFor(sectionsFor("production"));
    expect(copy).not.toMatch(/every (month|week)|job-ready|guaranteed? (job|offer|interview)/i);
    expect(copy).toContain("New articles added regularly");
  });
});
