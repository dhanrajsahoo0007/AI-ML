import { useId } from "react";
import { SERVICE_BY_ID } from "@/lib/cloud-catalog";
import { resolveAssetRef } from "@/lib/asset-schema";
import { findAsset, inlineSvg } from "@/lib/assets";
import { brandNameOf } from "@/lib/brand-names";
import { ProPlaceholder } from "@/components/mdx/pro-placeholder";
import { InvalidProps } from "@/components/teach/props";
import type { AnimatedDiagramProps } from "./animated-diagram";
// The renderers load lazily, only on pages that render one (see ./lazy.client.tsx). They are still server-rendered.
import { AnimatedDiagram, LayoutDiagram, SequenceDiagram } from "./lazy.client";
import { unknownEmphasisIds } from "./build-view";
import { ANIMATED_SPECS } from "./animated-specs";
import { logoId } from "./diagram-icons";
import { CLOUD_PROVIDERS, isCloudProvider, type DiagramSpec, type LayoutSpec } from "./types";

type DiagramProps = Omit<AnimatedDiagramProps, "spec" | "alt" | "cloudNames" | "logos" | "idBase"> & {
  /** Asset ID, with or without the diagrams/animated prefix: "animated/messenger/aws". */
  spec?: string;
  /** Older form of `spec`: "messenger/aws". */
  name?: string;
};

/**
 * Server wrapper for <AnimatedDiagram> in MDX. Resolves the spec by asset ID (`spec="animated/messenger/aws"`,
 * or the older `name="messenger/aws"`) from assets/diagrams/animated and dispatches on its `kind`: architecture
 * specs go to AnimatedDiagram (with the short names of the cloud services its nodes refer to, instead of the
 * whole cloud catalog), sequence and layout specs to their lazily loaded renderers. All kinds get the sidecar's
 * alt text; premium assets render a Pro placeholder. Product logos (`icon: "logo:oss/qdrant"`) are read from the
 * asset manifest here and handed to the renderer as inline SVG, as <TechIcon> inlines them.
 *
 * `cloud` ("aws", "gcp" or "azure") is the provider the Services toggle starts on. It goes to the client renderer
 * as a prop and becomes the toggle's initial state, so this server render already draws that provider's names.
 * Sequence and layout specs have no toggle and never receive it; any other value is an authoring mistake and
 * fails like an unknown highlight id (production throws, dev shows a note), whatever the spec's kind.
 */
export function Diagram({ name, spec: specRef, highlight, path, cloud, ...props }: DiagramProps) {
  // SVG def ids come from this server render and travel in the RSC payload, so they match on hydration (a useId
  // inside the lazily loaded renderer would not).
  const idBase = useId();
  const ref = specRef ?? name;
  const id = ref ? resolveAssetRef("AnimatedDiagram", ref) : "";
  const spec = ANIMATED_SPECS[id];
  if (!spec) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`<AnimatedDiagram>: unknown diagram "${ref}" (looked for ${id}; see assets/diagrams/animated)`);
    }
    return <p className="text-sm text-muted-foreground">Unknown diagram: {ref}</p>;
  }
  const asset = findAsset(id);
  if (asset?.access === "premium") {
    // Premium assets are never sent until the gated asset route exists (plan §5.6 step 6).
    return <ProPlaceholder label={asset.title ?? spec.title} />;
  }
  if (cloud !== undefined && !isCloudProvider(cloud)) {
    const allowed = CLOUD_PROVIDERS.map((p) => `"${p}"`).join(", ");
    return (
      <InvalidProps
        message={`<AnimatedDiagram>: cloud must be one of ${allowed} in ${id}, got ${JSON.stringify(cloud)}`}
      />
    );
  }
  const alt = asset?.alt;
  if (spec.kind === "sequence") return <SequenceDiagram {...props} spec={spec} alt={alt} idBase={idBase} />;
  if (spec.kind === "layout")
    return <LayoutDiagram {...props} spec={spec} alt={alt} logos={logosFor(spec, id)} idBase={idBase} />;
  const unknown = unknownEmphasisIds(spec, highlight, path);
  if (unknown.length > 0) {
    const message = `<AnimatedDiagram>: highlight/path name unknown node ids in ${id}: ${unknown.join(", ")}`;
    if (process.env.NODE_ENV === "production") throw new Error(message);
    return <p className="text-sm text-muted-foreground">{message}</p>;
  }
  return (
    <AnimatedDiagram
      {...props}
      spec={spec}
      alt={alt}
      highlight={highlight}
      path={path}
      cloud={cloud}
      cloudNames={cloudNamesFor(spec)}
      logos={logosFor(spec, id)}
      idBase={idBase}
    />
  );
}

// Short names for the catalog ids a spec's nodes refer to, so the client gets a few strings, not the catalog.
function cloudNamesFor(spec: DiagramSpec) {
  const cloudNames: Record<string, string> = {};
  for (const node of spec.nodes) {
    for (const cloudRef of Object.values(node.cloud ?? {})) {
      const serviceId = typeof cloudRef === "string" ? cloudRef : cloudRef.id;
      if (serviceId && SERVICE_BY_ID[serviceId]) cloudNames[serviceId] = SERVICE_BY_ID[serviceId].short;
    }
  }
  return cloudNames;
}

// Inline SVG of the product logos a spec's nodes or shapes use, by logo id ("oss/qdrant"), so the client gets only
// those few logos. A brand whose logo we may not show (listed in governance/logo-verdicts.yaml with no file) is left
// out, and the renderers draw that node or shape with its label only. The spec lint rejects unknown ids; one that
// still fails to resolve throws in production and is left out in `next dev` (label only there too).
export function logosFor(spec: DiagramSpec | LayoutSpec, specId: string) {
  const icons = spec.kind === "layout" ? spec.shapes.map((s) => s.icon) : spec.nodes.map((n) => n.icon);
  const logos: Record<string, string> = {};
  for (const id of icons.map(logoId)) {
    if (!id || logos[id]) continue;
    const assetId = resolveAssetRef("TechIcon", id);
    if (brandNameOf(assetId)) continue;
    const asset = findAsset(assetId);
    try {
      if (asset?.type !== "tech-icon") throw new Error("no such logo in assets/logos/tech");
      logos[id] = inlineSvg(asset);
    } catch (err) {
      if (process.env.NODE_ENV === "production")
        throw new Error(`<AnimatedDiagram>: logo "${id}" in ${specId}: ${(err as Error).message}`);
    }
  }
  return logos;
}
