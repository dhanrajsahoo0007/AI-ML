import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SystemLogo, logoName } from "@/components/case-studies/system-logo";
import { CompanyLogo } from "@/components/company-logo";
import { TechIcon } from "@/components/mdx/assets";
import { brandNameOf } from "@/lib/brand-names";
import { COMPANY_LOGOS } from "@/lib/company-logos";

// The logo rule (apps/web/assets/AGENTS.md): a brand whose verdict in governance/logo-verdicts.yaml is not `ok` has
// no file, but content still names its ID. Each consumer degrades to the name or a monogram, never to an error.
// These IDs come from the real register; the diagram fallbacks are in tests/unit/diagrams/logos.test.ts.
//
// The asset manifest (src/generated/asset-manifest.json) is a build output: CI's test job never has it, and a local
// copy can be stale. So the manifest reads are faked: only the kept logos listed here have a file.
const KEPT_LOGOS = vi.hoisted(() => new Set(["logos/tech/oss/redis"]));
vi.mock("@/lib/assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/assets")>()),
  findAsset: (id: string) => (KEPT_LOGOS.has(id) ? { id, type: "tech-icon" } : null),
  inlineSvg: (asset: { id: string }) => `<svg viewBox="0 0 24 24" data-test-logo="${asset.id}"></svg>`,
}));

describe("brandNameOf", () => {
  it("names the brands shown by name only, and nothing else", () => {
    expect(brandNameOf("logos/tech/oss/postgresql")).toBe("PostgreSQL");
    expect(brandNameOf("logos/systems/youtube")).toBe("YouTube");
    expect(brandNameOf("logos/companies/openai")).toBe("OpenAI");
    // A logo we keep, and an ID nobody knows.
    expect(brandNameOf("logos/tech/oss/redis")).toBeUndefined();
    expect(brandNameOf("logos/tech/oss/no-such-thing")).toBeUndefined();
    expect(brandNameOf("toString")).toBeUndefined();
  });
});

describe("<CompanyLogo> for a company whose logo was removed", () => {
  it("renders the coloured monogram", () => {
    expect(COMPANY_LOGOS.openai).toBeUndefined();
    const html = renderToStaticMarkup(<CompanyLogo company={{ slug: "openai", name: "OpenAI" }} />);
    expect(html).not.toContain("<svg");
    expect(html).toMatch(/<span[^>]*>OP<\/span>/);
  });

  it("still draws a logo we keep", () => {
    const html = renderToStaticMarkup(<CompanyLogo company={{ slug: "hugging-face", name: "Hugging Face" }} />);
    expect(html).toContain("<svg");
  });
});

describe("<SystemLogo> for a brand shown by name only", () => {
  it("renders a monogram tile by default (case-study title, hub card)", () => {
    const html = renderToStaticMarkup(<SystemLogo id="systems/uber-eats" title="Uber Eats" />);
    expect(html).toContain('data-system-logo="systems/uber-eats"');
    expect(html).toContain('aria-label="Uber Eats"');
    expect(html).toContain(">UE<");
  });

  it('renders the brand name as text with fallback="name" (the "Modelled on" row)', () => {
    const html = renderToStaticMarkup(<SystemLogo id="tech/oss/apache-kafka" size="sm" fallback="name" />);
    expect(html).toContain("data-brand-name");
    expect(html).toContain(">Apache Kafka</span>");
    expect(html).not.toContain("<svg");
  });

  it('keeps the logo tile for a brand with a file, even with fallback="name"', () => {
    const html = renderToStaticMarkup(<SystemLogo id="tech/oss/redis" size="sm" fallback="name" title="Redis" />);
    expect(html).not.toContain("data-brand-name");
    expect(html).toContain("<svg");
  });

  it("names a logo id from the register, else from the id", () => {
    expect(logoName("tech/oss/rocksdb")).toBe("RocksDB");
    expect(logoName("tech/oss/redis")).toBe("redis");
  });
});

describe("<TechIcon> for a brand shown by name only", () => {
  it("prints the brand's name instead of a logo", () => {
    const html = renderToStaticMarkup(<TechIcon id="oss/postgresql" />);
    expect(html).toBe('<span data-brand-name="oss/postgresql">PostgreSQL</span>');
  });
});
