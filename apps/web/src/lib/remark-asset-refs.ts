import { resolveAssetRef } from "@/lib/asset-schema";
import { brandNameOf } from "@/lib/brand-names";

// Two rewrites of asset tags while the MDX compiles, before any JSX exists:
//
// 1. `<Mermaid ref="system-design/wal" />` is the documented way to reuse a diagram from assets/diagrams/mermaid/
//    (plan §5.6), but React reserves `ref`: Server Components reject it at render. The attribute becomes `id`.
// 2. `<TechIcon id="oss/postgresql" /> PostgreSQL`: when the brand's logo may not be shown (no file; listed in
//    governance/logo-verdicts.yaml), <TechIcon> prints the brand's name instead. Nearly every use is followed by
//    that name already, so there the tag is removed, with the space after it, and the name is not printed twice.
//    A tag whose following text does not name the brand stays and renders the name.

type JsxAttribute = { type: string; name?: string; value?: unknown };
type Node = { type: string; name?: string | null; value?: string; attributes?: JsxAttribute[]; children?: Node[] };

/** How much of the text after a <TechIcon> is searched for the brand's name. */
const NAME_WINDOW = 48;

/**
 * True when `text` names the brand: its whole name, or any word of it with four or more letters ("Kafka" for
 * Apache Kafka, "Azure" for Microsoft Azure). Case does not matter.
 */
export function namesBrand(text: string, name: string): boolean {
  const haystack = text.toLowerCase();
  const needle = name.toLowerCase();
  if (haystack.includes(needle)) return true;
  return (needle.match(/[a-z0-9]+/g) ?? []).some(
    (word) => word.length >= 4 && new RegExp(`(?<![a-z0-9])${word}(?![a-z0-9])`).test(haystack)
  );
}

const isTechIcon = (node: Node) => node.type === "mdxJsxTextElement" && node.name === "TechIcon";

/** The name a <TechIcon> would print in place of a logo we may not show, or undefined for any other node. */
function nameOnlyBrand(node: Node): string | undefined {
  if (!isTechIcon(node)) return undefined;
  const id = node.attributes?.find((a) => a.type === "mdxJsxAttribute" && a.name === "id")?.value;
  return typeof id === "string" ? brandNameOf(resolveAssetRef("TechIcon", id)) : undefined;
}

/** The readable text of a node, without other <TechIcon> tags. */
function plainText(node: Node): string {
  if (isTechIcon(node)) return "";
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(plainText).join("");
}

/** Removes each name-only <TechIcon> whose following text already names its brand, and the space after it. */
function dropNamedBrandIcons(children: Node[]): Node[] {
  const out: Node[] = [];
  let trimNext = false;
  children.forEach((child, i) => {
    const name = nameOnlyBrand(child);
    if (name) {
      let after = "";
      for (let j = i + 1; j < children.length && after.trimStart().length < NAME_WINDOW; j++) {
        after += plainText(children[j]);
      }
      if (namesBrand(after.trimStart().slice(0, NAME_WINDOW), name)) {
        trimNext = true;
        return;
      }
    }
    if (trimNext && child.type === "text" && typeof child.value === "string") child.value = child.value.trimStart();
    trimNext = false;
    out.push(child);
  });
  return out;
}

export function remarkAssetRefs() {
  const visit = (node: Node) => {
    if ((node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") && node.name === "Mermaid") {
      for (const attr of node.attributes ?? []) {
        if (attr.type === "mdxJsxAttribute" && attr.name === "ref") attr.name = "id";
      }
    }
    if (node.children?.some((c) => nameOnlyBrand(c))) node.children = dropNamedBrandIcons(node.children);
    node.children?.forEach(visit);
  };
  return (tree: Node) => visit(tree);
}
