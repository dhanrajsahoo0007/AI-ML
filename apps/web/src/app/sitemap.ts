import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/business";
import { isDraftPage } from "@/features/pages";
import { loadSection, visibleSections } from "@/features/sections";

// URLs only, never content (plan §11.10). Sections come from the registry: only `on` sections are listed,
// so `hidden` and `off` sections never appear (plan §5.1.1). A site page that is still a draft (a business value it
// uses is TODO, `src/features/pages/draft.ts`) is left out until it is filled.

const STATIC_PATHS = ["/", "/pricing"];

/** Site pages (`content/pages/<slug>.mdx`), served at `/<slug>`. */
const SITE_PAGES = [
  "contact",
  "security",
  "accessibility",
  "legal/terms",
  "legal/privacy",
  "legal/refunds",
  "legal/attributions",
  "legal/copyright",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map((p) => ({ url: `${SITE_URL}${p === "/" ? "" : p}` }));
  for (const slug of SITE_PAGES) {
    if (!(await isDraftPage(slug))) entries.push({ url: `${SITE_URL}/${slug}` });
  }

  for (const def of visibleSections()) {
    const { section, kind, items } = await loadSection(def);
    for (const entry of kind.sitemap(section, items)) {
      entries.push({ url: `${SITE_URL}${entry.url}`, lastModified: entry.lastModified });
    }
  }
  return entries;
}
