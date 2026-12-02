import type { SectionDef } from "@/features/sections";

// The feature bullets of the Free and Pro plans on /pricing. Every section a bullet names comes from the section
// registry (content/sections.yaml), and only sections that are `on` in the build's environment are named: a plan
// must not advertise a section visitors can't open (a `hidden` or `off` one). No bullet promises a schedule or an
// outcome.

/** One bullet; `strong` is the emphasised first word(s). */
export interface PlanFeature {
  strong?: string;
  text: string;
}

type Section = Pick<SectionDef, "kind" | "label" | "state" | "access">;

// "A, B and C" (British list style, as in the rest of the site's copy: no comma before "and").
const list = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

/** The plans' bullets for sections resolved for one environment (`visibleSections()` or any resolved list). */
export function planFeatures(sections: Section[]): { free: PlanFeature[]; pro: PlanFeature[] } {
  const on = sections.filter((s) => s.state === "on");
  // Article sections whose articles are premium by default: what "every deep-dive" covers.
  const deepDives = on.filter((s) => s.kind === "docs" && s.access?.default === "premium").map((s) => s.label);
  const questionBank = on.find((s) => s.kind === "question-bank");
  const directory = on.find((s) => s.kind === "directory");

  const free: PlanFeature[] = [
    { text: "All section overviews and hubs" },
    { text: "Selected full articles in every section" },
    ...(questionBank ? [{ text: `${questionBank.label} questions (answers to selected categories)` }] : []),
    ...(directory ? [{ text: `${directory.label} directory` }] : []),
    { text: "Track progress on free articles" },
  ];

  const pro: PlanFeature[] = [
    { strong: "Every", text: deepDives.length > 0 ? `deep-dive in ${list.format(deepDives)}` : "deep-dive" },
    ...(questionBank ? [{ strong: "Every", text: "interview answer, with diagrams and trade-offs" }] : []),
    ...(directory ? [{ text: "All company question sets" }] : []),
    { text: "Progress tracking and bookmarks across devices" },
    { text: "New articles added regularly" },
    { text: "Cancel any time; you keep Pro until the end of the period you've paid for" },
    { text: "7-day money-back guarantee on your first payment" },
  ];

  return { free, pro };
}
