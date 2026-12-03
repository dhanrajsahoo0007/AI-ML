# assets/: the asset library

Every reusable image, diagram, logo and download, stored once and used by **ID** (plan §5.6). The ID is the path
under this folder without the extension, e.g. `<Img id="logos/companies/openai" />` or
`<AnimatedDiagram spec="animated/messenger/aws" />`. Built by `apps/web/scripts/build-assets.ts` before every build.

````
LICENSES.yaml                         third-party sources: licence, attribution, trademark notice
remote.yaml                           files too big for git (> 5 MB), kept in R2 (not used yet)
brand/                                logo, favicon source, social avatar (always public)
images/<topic>/<slug>.{png,jpg,webp,avif,gif}   ≤ 1 MB → AVIF + WebP at 480/960/1600 + blur placeholder
diagrams/mermaid/<topic>/<slug>.mmd   → light + dark SVG (same pipeline as ```mermaid fences) + PNG
diagrams/excalidraw/<topic>/<slug>.excalidraw   → light + dark SVG + PNG
diagrams/animated/<topic>/<slug>.ts   AnimatedDiagram specs (export default a DiagramSpec, SequenceSpec or LayoutSpec)
diagrams/svg/<topic>/<slug>.svg       static SVG, ≤ 200 KB → optimised, inlined + PNG
logos/companies/<slug>.svg            → src/lib/company-logos.ts (generated)
logos/systems/<slug>.svg              → <SystemLogo> (case studies: frontmatter `logo`/`modelledOn`, <ModelCard logo>)
logos/tech/<vendor>/<slug>.svg        → <TechIcon id="vendor/slug" />, diagram `icon: "logo:vendor/slug"`
icons/<slug>.svg                      custom icons beyond lucide
og/                                   Open Graph templates and backgrounds (always public)
downloads/<slug>.{pdf,zip,csv}        → <Download id="…" />
````

Names are kebab-case. Metadata goes in an optional sidecar next to the file, `<slug>.meta.yaml` (schema in
`apps/web/src/lib/asset-schema.ts`):

```yaml
title: Consistent hashing ring
alt: Ring of hash slots with three servers and keys mapped clockwise to the next server # required for images and diagrams
caption: Keys move only between neighbours when a node joins
tags: [hashing, partitioning, system-design] # `shared` = always public (emails, pricing, landing)
access: free # free | premium: premium files never go to public/
source: original # or a key from LICENSES.yaml (required for logos)
brand: redis # brand logos only: the key in governance/logo-verdicts.yaml, whose verdict must be ok
author: dhanraj
created: 2026-11-07
```

## Use

| MDX                                                    | Shows                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| `<Img id="images/cloud/aws-console-vpc" />`            | raster (srcset, width/height, lazy) or inline SVG          |
| `<Figure id="diagrams/svg/system-design/cap" />`       | any image or diagram with its caption                      |
| `<Diagram id="excalidraw/system-design/ring" />`       | any diagram under `diagrams/`; light/dark follow the theme |
| `<Mermaid ref="system-design/write-ahead-log" />`      | the .mmd file of that ID under `diagrams/mermaid/`         |
| `<AnimatedDiagram spec="animated/messenger/aws" />`    | animated spec (the older `name` prop still works)          |
| `<TechIcon id="aws/lambda" />`                         | `logos/tech/<vendor>/<slug>.svg`, inline with text         |
| `<Download id="downloads/system-design-cheatsheet" />` | free: static file; premium: "Pro" placeholder for now      |

## Commands (from the repo root)

- `npm run asset:new -w web -- diagrams/mermaid/system-design/write-ahead-log` scaffolds the file and its sidecar
  (`--from <file>` copies an existing image, SVG or download in).
- `npm run asset:find -w web -- hashing` searches IDs, titles, tags and alt text, and prints the MDX to use.
- `npm run assets -w web` builds everything (also runs in `prebuild`): writes the asset manifest
  (src/generated/asset-manifest.json), renders into `.build-cache/assets/`, copies public files to `public/_a/<hash>/`
  and premium files to `.build/private-assets/`, and regenerates `apps/web/src/lib/company-logos.ts`,
  `apps/web/src/lib/brand-names.ts` and `apps/web/src/components/diagrams/animated-specs.ts`.
- `npm run content-check -w web` validates the library: IDs exist, alt text, licences, the logo rule below, size
  limits, duplicate files, no premium asset on a free page, generated files up to date; unused assets are warnings.

## Logos: the verdict register

Owner's standing rule: a third-party logo is shown only when a licence or the vendor's own terms clearly allow it;
otherwise the page shows the product or company **name** with no logo. The register is
`governance/logo-verdicts.yaml` (repo root): one entry per brand (kebab-case key) with `name`, `verdict` (`ok`,
`needs-permission`, `unclear`), `basis` (required when `ok`), `evidence` (https URL or null), optional
`decidingText` and `conditions`, `checkedOn`, `checkedBy` and `assetIds` (every logo ID the brand has or had).

- A file under `logos/` (other than an in-house `glyph-mark` system logo) needs `brand: <key>` in its sidecar, and that
  brand must be `ok` and list the ID in `assetIds`. Anything else fails the asset build and content-check.
- A brand that is not `ok` has **no file**, but content keeps naming its IDs. `apps/web/src/lib/brand-names.ts`
  (generated: register IDs without a file → name) drives the fallbacks: `<TechIcon>` prints the name (and
  `apps/web/src/lib/remark-asset-refs.ts` drops the tag when the text after it already names the brand); company chips
  show a monogram; `<SystemLogo>` shows a monogram tile, or the name with `fallback="name"` (the "Modelled on" row);
  diagram nodes and layout cells draw the label only (the lint still leaves room for the tile).
- Validation accepts such a known brand ID in `<TechIcon>`, frontmatter `logo`/`modelledOn`, `<ModelCard logo>` and
  diagram `logo:` icons, and still fails an ID that is neither a file nor in the register. `<Img>`/`<Figure>` on a
  name-only ID fails.

**Adding (or restoring) a logo:** first set the brand's entry in `governance/logo-verdicts.yaml` to `verdict: ok` with
`basis`, an `evidence` URL and the deciding sentence (`decidingText`), and the logo ID in `assetIds`; then add the SVG
with a sidecar carrying `source: <LICENSES.yaml key>` and `brand: <key>`; then `npm run assets -w web` and commit the
regenerated files. No evidence, no file: ask the owner.

## Animated diagram specs

`diagrams/animated/<topic>/<slug>.ts` default-exports one of three kinds (types in
`apps/web/src/components/diagrams/types.ts`); the same `<AnimatedDiagram>` tag renders all of them and dispatches on
`kind` in `apps/web/src/components/diagrams/diagram.tsx`:

| `kind`                     | Type           | Use for                                                     |
| -------------------------- | -------------- | ----------------------------------------------------------- |
| omitted / `"architecture"` | `DiagramSpec`  | zones, nodes, edges, build steps, `highlight`/`path` in MDX |
| `"sequence"`               | `SequenceSpec` | lanes and messages over time (handshakes, 2PC, retries)     |
| `"layout"`                 | `LayoutSpec`   | static shapes revealed by step (B-tree pages, hash rings)   |

- `asset:new` scaffolds a `DiagramSpec`; for the other kinds change the type and add `kind`.
- Every spec must pass `lintSpec` (`apps/web/src/components/diagrams/spec-lint.ts`): unique ids, contiguous steps,
  edges and arrows that name existing nodes or shapes, boxes inside the canvas and not overlapping, labels that fit.
  `apps/web/tests/unit/diagrams/specs.test.ts` lints every spec in the folder, so `npm test` fails on a broken one.
  Fix the spec (widen the node, move it), not the lint rule.
- Glyph names for `icon` are listed in `apps/web/src/components/diagrams/glyphs.tsx` (`GLYPH_NAMES`); anything else
  falls back to a Lucide icon from `apps/web/src/lib/icons.ts`.
- The three renderers load lazily from `apps/web/src/components/diagrams/lazy.client.tsx` (next/dynamic only splits
  client components when called from a client module). Ids for SVG defs come from `useId` in the server wrapper
  and are passed down as `idBase`: a `useId` inside a next/dynamic island does not match between SSR and
  hydration. The teaching widgets and `Tabs` follow the same rule.
- Author reference with full examples of every kind and `composeSpecs`:
  `apps/web/content/system-design/COMPONENTS.md` §3.

## Rules and gotchas

- **Never paste media into `apps/web/public/`** and never hand-edit the generated files above; content-check fails
  when they are stale.
- Only free assets used by a page that is visible in the build's environment (`APP_ENV`, section registry), plus
  `brand/`, `og/` and assets tagged `shared`, are copied to `public/_a/`. The build fails if anything else lands
  there. Assets of hidden or off sections never ship publicly.
- **Premium assets** (`access: premium`) never reach `public/`; for now they render a Pro placeholder linking to
  `/pricing`. A gated `/api/assets/*` route comes with the paywall.
- Every image and diagram needs `alt`. Third-party files need a `source:` key that exists in `LICENSES.yaml`
  (with attribution and trademark text when required). `/legal/attributions` is generated from `LICENSES.yaml` at
  build time (`apps/web/src/features/pages/attributions.ts`), so a new font or browser-side library goes in the
  register too, with its full licence text under `apps/web/licenses/` as `licenseFile` when the licence asks for
  it (OFL fonts, Apache-2.0). Remove a `LICENSES.yaml` entry once nothing uses it.
- Excalidraw: no diagram uses it yet, so it has no register entry. The first exported Excalidraw diagram embeds
  Excalifont: add `excalidraw` (MIT) and `excalifont` (OFL-1.1, with its licence text) in the same PR.
- Size limits: images ≤ 1 MB, SVG ≤ 200 KB; bigger files belong in `remote.yaml` (R2, not set up yet).
- SVG ids are made unique per diagram on build so inlined SVGs don't collide (gradient ids in logos did).
- **Mermaid number rounding:** rendered SVG geometry is rounded to 2 decimals by `roundNumbers()` in
  `apps/web/scripts/render-mermaid.svg.mjs`. Numbers in path data can touch ("1.004.5" means 1.004 then .5), so the
  rounder inserts a space where two rounded numbers would merge ("1 .5", not "1.5"). Keep that test
  (`apps/web/scripts/render-mermaid.svg.test.mjs`) when touching it; merged numbers silently distort diagrams.
- Chromium is launched only when a Mermaid or Excalidraw asset needs rendering; results are cached by content hash
  in `.build-cache/assets/`.
- Asset files are read with `fs` during render (build time). Nothing may re-render them at request time on Workers.

## Tests

`apps/web/tests/unit/assets/`, `apps/web/scripts/build-assets.render.test.mjs`,
`apps/web/scripts/render-mermaid.svg.test.mjs` (`npm run test:scripts -w web`); the leak suite
(`apps/web/tests/e2e/leak.spec.ts`) checks no premium asset is public.
