import { describe, expect, it } from "vitest";
import { serialize } from "next-mdx-remote/serialize";
import { namesBrand, remarkAssetRefs } from "@/lib/remark-asset-refs";

// React Server Components reject a `ref` prop ("Refs cannot be used in Server Components"), which broke the
// production build for `<Mermaid ref="…" />`; the plugin must rename it before the MDX becomes JSX.
describe("remarkAssetRefs", () => {
  const compile = async (source: string) =>
    (await serialize(source, { mdxOptions: { remarkPlugins: [remarkAssetRefs] } })).compiledSource;

  it("renames ref to id on <Mermaid>, block and inline", async () => {
    const code = await compile('<Mermaid ref="system-design/wal" caption="WAL" />\n\nText <Mermaid ref="a/b" /> here.');
    expect(code).toContain('id: "system-design/wal"');
    expect(code).toContain('id: "a/b"');
    expect(code).not.toMatch(/\bref:/);
  });

  it("leaves other components alone", async () => {
    expect(await compile('<Img id="images/a/b" />')).toContain('id: "images/a/b"');
  });

  // Brands whose logo we may not show (governance/logo-verdicts.yaml, no file) render their name in <TechIcon>; when
  // the text after the tag already names the brand, the tag is dropped so the name is not printed twice.
  it("drops a name-only <TechIcon> when the following text names the brand, and the space after it", async () => {
    const code = await compile(
      'Store it in <TechIcon id="oss/postgresql" /> PostgreSQL, then (<TechIcon id="oss/apache-kafka" /> Kafka).'
    );
    expect(code).not.toContain("TechIcon");
    expect(code).toContain('children: ["Store it in ", "PostgreSQL, then (", "Kafka)."]');
  });

  it("keeps a name-only <TechIcon> when the following text does not name the brand (it then prints the name)", async () => {
    const code = await compile('Libraries: <TechIcon id="oss/meta" /> Llama 3.');
    expect(code).toContain('id: "oss/meta"');
  });

  it("keeps <TechIcon> for a logo that has a file", async () => {
    const code = await compile('Cache in <TechIcon id="oss/redis" /> Redis.');
    expect(code).toContain('id: "oss/redis"');
  });
});

describe("namesBrand", () => {
  it("matches the whole name or a word of four letters or more, ignoring case", () => {
    expect(namesBrand("PostgreSQL with pgvector", "PostgreSQL")).toBe(true);
    expect(namesBrand("Kafka topic keyed by id", "Apache Kafka")).toBe(true);
    expect(namesBrand("azure ai search", "Microsoft Azure")).toBe(true);
    expect(namesBrand("Llama 3", "Meta")).toBe(false);
    // Whole words only, and short words never count on their own.
    expect(namesBrand("Kafkaesque", "Apache Kafka")).toBe(false);
    expect(namesBrand("an AI model", "Jina AI")).toBe(false);
  });
});
