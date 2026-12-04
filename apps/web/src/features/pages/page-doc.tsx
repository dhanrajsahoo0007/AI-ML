import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import yaml from "js-yaml";
import { cache, type ReactElement } from "react";
import { compileMDX } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { rehypeHeadingIds, type DocHeading } from "@/lib/doc-headings";
import { business, todoBusinessKeys } from "@/config/business";
import { licensesSchema } from "@/lib/asset-schema";
import { resolvePlaceholders } from "./placeholders";
import { draftKeys, draftRobots } from "./draft";
import { ATTRIBUTIONS_SLUG, attributionsMarkdown } from "./attributions";
import { StorageTable } from "./storage-table";

// Loads a simple site page (legal, contact, security) from content/pages/<slug>.mdx. Same compile approach
// as the article loader in lib/mdx-doc.tsx, minus the article components, plus placeholder resolution and the
// generated blocks below (built from the governance registers and the licence register at build time).
// /legal/attributions is the MDX intro followed by a list generated from apps/web/assets/LICENSES.yaml.

/** Components a site page may use. `<StorageTable />`: the privacy page's cookie and storage table (T-046). */
const PAGE_COMPONENTS = { StorageTable };

/** The generated Markdown appended to a page's MDX, by slug. */
async function generatedPart(slug: string): Promise<string> {
  if (slug !== ATTRIBUTIONS_SLUG) return "";
  const root = process.cwd();
  const licenses = licensesSchema.parse(
    yaml.load(await fs.readFile(path.join(root, "assets", "LICENSES.yaml"), "utf8"))
  );
  const files = new Map<string, string | null>();
  for (const entry of Object.values(licenses)) {
    if (!entry.licenseFile) continue;
    const text = await fs.readFile(path.join(root, entry.licenseFile), "utf8").catch(() => null);
    files.set(entry.licenseFile, text);
  }
  return `\n\n${attributionsMarkdown(licenses, (file) => files.get(file) ?? null)}`;
}

export interface PageDoc {
  title: string;
  description?: string;
  body: ReactElement;
  headings: DocHeading[];
  /** A business value the page uses is still TODO: show the draft notice, `noindex`, leave out of the sitemap. */
  draft: boolean;
}

function readPageSource(slug: string) {
  return fs.readFile(path.join(process.cwd(), "content", "pages", `${slug}.mdx`), "utf8");
}

/** True while any business value the page uses is still a TODO (`src/features/pages/draft.ts`). */
export async function isDraftPage(slug: string, todoKeys: readonly string[] = todoBusinessKeys()): Promise<boolean> {
  return draftKeys(await readPageSource(slug), todoKeys).length > 0;
}

export const loadPageDoc = cache(async function loadPageDoc(slug: string): Promise<PageDoc> {
  const raw = await readPageSource(slug);
  const { data, content } = matter(raw);
  const headings: DocHeading[] = [];
  const { content: body } = await compileMDX({
    source: resolvePlaceholders(content, business) + (await generatedPart(slug)),
    components: PAGE_COMPONENTS,
    options: {
      parseFrontmatter: false,
      mdxOptions: {
        remarkPlugins: [remarkGfm],
        rehypePlugins: [[rehypeHeadingIds, { headings }]],
      },
    },
  });
  return {
    title: resolvePlaceholders(String(data.title ?? slug), business, { escape: false }),
    description:
      typeof data.description === "string"
        ? resolvePlaceholders(data.description, business, { escape: false })
        : undefined,
    body: body as ReactElement,
    headings,
    draft: draftKeys(raw, todoBusinessKeys()).length > 0,
  };
});

/** Metadata for a page, read from its frontmatter. A draft page is `noindex`. */
export async function pageMetadata(slug: string) {
  const { title, description, draft } = await loadPageDoc(slug);
  const robots = draftRobots(draft);
  return { title, description, alternates: { canonical: `/${slug}` }, ...(robots ? { robots } : {}) };
}
