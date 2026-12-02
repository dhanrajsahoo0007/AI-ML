import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnimatedDiagram } from "@/components/diagrams/animated-diagram";
import { Diagram } from "@/components/diagrams/diagram";
import { LayoutDiagram } from "@/components/diagrams/layout-diagram.client";
import type { DiagramSpec, LayoutSpec } from "@/components/diagrams/types";
import { renderHtml } from "../render-html";

// Product logos in diagram nodes (`icon: "logo:<vendor>/<slug>"`). The asset manifest is a build output that unit
// tests do not have, so the wrapper's manifest reads are replaced by a fake: every logos/tech id resolves to a small
// marked SVG unless the test lists it as missing.
const manifest = vi.hoisted(() => ({ missing: new Set<string>() }));
vi.mock("@/lib/assets", () => ({
  findAsset: (id: string) =>
    id.startsWith("logos/tech/") && !manifest.missing.has(id) ? { id, type: "tech-icon" } : null,
  inlineSvg: (asset: { id: string }) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-test-logo="${asset.id}"><path d="M0 0h24v24H0z"/></svg>`,
}));

afterEach(() => {
  manifest.missing.clear();
  vi.unstubAllEnvs();
});

const QDRANT = '<svg viewBox="0 0 24 24"><path d="M1 1h22v22H1z"/></svg>';

const spec: DiagramSpec = {
  title: "Logos",
  width: 600,
  height: 200,
  zones: [],
  nodes: [
    { id: "vec", label: "Vector DB", sub: "Qdrant", icon: "logo:oss/qdrant", tone: "violet", x: 100, y: 100, w: 140 },
    { id: "db", label: "Database", icon: "database", tone: "violet", x: 400, y: 100 },
  ],
  edges: [{ from: "vec", to: "db" }],
};

describe("logos in architecture nodes", () => {
  it("draws the logo's markup on a white tile where the icon goes, and starts the text after it", () => {
    const html = renderToStaticMarkup(createElement(AnimatedDiagram, { spec, logos: { "oss/qdrant": QDRANT } }));
    const node = html.match(/<g[^>]*data-node="vec"[\s\S]*?<\/text><\/g><\/g>/)?.[0] ?? "";
    expect(node).toContain('data-logo="oss/qdrant"');
    // The tile sits on the icon's spot (x + 8 of the 30..170 card, 36 square) and stays white in both themes.
    expect(node).toMatch(
      /<rect x="38" y="82" width="36" height="36" rx="9" style="fill:#ffffff;stroke:var\(--dg-violet\)"/
    );
    expect(node).toContain(`<svg x="44" y="88" width="24" height="24" style="color:#171717">${QDRANT}</svg>`);
    expect(node).toMatch(/<text x="82" y="97" text-anchor="start"[^>]*>Vector DB<\/text>/);
    // A logo replaces the icon: no soft icon tile behind it.
    expect(node).not.toContain("var(--dg-violet-soft)");
  });

  it("leaves glyph icons as they were", () => {
    const html = renderToStaticMarkup(createElement(AnimatedDiagram, { spec, logos: { "oss/qdrant": QDRANT } }));
    const without = renderToStaticMarkup(
      createElement(AnimatedDiagram, { spec: { ...spec, nodes: [spec.nodes[1]], edges: [] } })
    );
    const db = (h: string) => h.match(/<g[^>]*data-node="db"[\s\S]*?Database<\/text><\/g><\/g>/)?.[0];
    expect(db(html)).toBe(db(without));
  });

  it("shows the product's initials when the renderer gets no markup for the logo", () => {
    const html = renderToStaticMarkup(createElement(AnimatedDiagram, { spec }));
    expect(html).toMatch(/data-logo="oss\/qdrant"><rect[^>]*><\/rect><text[^>]*>QD<\/text>/);
  });
});

describe("logos in layout boxes", () => {
  const layout: LayoutSpec = {
    kind: "layout",
    title: "Logo cells",
    width: 400,
    height: 100,
    shapes: [
      { id: "pg", type: "box", x: 10, y: 10, w: 200, h: 44, label: "PostgreSQL", icon: "logo:oss/postgresql" },
      { id: "plain", type: "box", x: 220, y: 10, w: 170, h: 44, label: "Files" },
    ],
  };

  it("puts the tile at the left and centres the text in the room right of it", () => {
    const html = renderToStaticMarkup(
      createElement(LayoutDiagram, { spec: layout, logos: { "oss/postgresql": QDRANT } })
    );
    expect(html).toContain('data-logo="oss/postgresql"');
    expect(html).toMatch(/<rect x="18" y="14" width="36" height="36" rx="9" style="fill:#ffffff/);
    // The box runs 10..210; the text centres in 58..210.
    expect(html).toMatch(/<text x="134" y="36.5" text-anchor="middle"[^>]*>PostgreSQL<\/text>/);
    expect(html).toMatch(/<text x="305" y="36.5" text-anchor="middle"[^>]*>Files<\/text>/);
  });
});

describe("Diagram wrapper resolves logos from the asset manifest", () => {
  it("inlines each logo a spec uses into the server render (architecture)", async () => {
    const html = await renderHtml(createElement(Diagram, { name: "rag/stack-layers" }));
    expect(html).toContain('data-logo="oss/qdrant"');
    expect(html).toContain('data-test-logo="logos/tech/oss/qdrant"');
    expect(html).toContain('data-test-logo="logos/tech/ai/openai"');
    // Glyph nodes beside them keep their drawings.
    expect(html).toContain('data-node="parse"');
  });

  it("inlines logos for layout specs too", async () => {
    const html = await renderHtml(createElement(Diagram, { name: "rag/stack-reference" }));
    expect(html).toContain('data-test-logo="logos/tech/oss/postgresql"');
  });

  it("fails a production render on a logo the manifest does not have, and shows initials in development", async () => {
    manifest.missing.add("logos/tech/oss/qdrant");
    const dev = await renderHtml(createElement(Diagram, { name: "rag/stack-layers" }));
    expect(dev).toMatch(/data-logo="oss\/qdrant"><rect[^>]*><\/rect><text[^>]*>QD<\/text>/);
    vi.stubEnv("NODE_ENV", "production");
    expect(() => renderToStaticMarkup(createElement(Diagram, { name: "rag/stack-layers" }))).toThrow(
      '<AnimatedDiagram>: logo "oss/qdrant" in diagrams/animated/rag/stack-layers: no such logo in assets/logos/tech'
    );
  });
});
