// G-SEC-03: GitHub workflows pin what they run and limit their token. In every .github/workflows/*.yml, each
// `uses:` names a full 40-hex commit SHA (a local `./…` workflow or action is fine), each container image
// (`image:`, `container: <image>`, `uses: docker://…`) is pinned with `@sha256:`, and the file has a top-level
// `permissions:` block.
import { finding, type Check, type Finding } from "../types";

const WORKFLOWS = ".github/workflows/";
const SHA = /@[0-9a-f]{40}$/;
const DIGEST = /@sha256:[0-9a-f]{64}$/;

const check: Check = {
  id: "G-SEC-03",
  area: "security",
  title: "Workflows pin actions and images and set permissions",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const findings: Finding[] = [];
    const files = ctx.trackedFiles().filter((f) => f.startsWith(WORKFLOWS) && /\.ya?ml$/.test(f));
    for (const file of files) {
      const lines = (ctx.read(file) ?? "").split("\n");
      const name = file.slice(WORKFLOWS.length);
      if (!lines.some((line) => /^permissions\s*:/.test(line))) {
        findings.push(
          finding(check, {
            key: `${name}/permissions`,
            file,
            line: 1,
            message: `${file} has no top-level permissions block, so jobs get the repository's default token rights`,
            fix: "Add `permissions: contents: read` at the top level and widen it per job only where a job needs it",
          })
        );
      }
      lines.forEach((text, i) => {
        const code = text.replace(/\s+#.*$/, "");
        const uses = /^\s*(?:-\s+)?uses:\s*["']?([^"'\s]+)/.exec(code)?.[1];
        const image =
          /^\s*(?:-\s+)?image:\s*["']?([^"'\s]+)/.exec(code)?.[1] ??
          /^\s*container:\s*["']?([^"'\s{]+)/.exec(code)?.[1] ??
          (uses?.startsWith("docker://") ? uses.slice("docker://".length) : undefined);
        if (uses && !uses.startsWith("./") && !uses.startsWith("docker://") && !SHA.test(uses)) {
          findings.push(
            finding(check, {
              key: `${name}/uses/${uses}`,
              file,
              line: i + 1,
              message: `${uses} is not pinned to a commit SHA`,
              fix: "Pin it to the full 40-character commit SHA of the release, with the version in a comment (`@<sha> # v1.2.3`)",
            })
          );
        }
        if (image && !image.startsWith("${{") && !DIGEST.test(image)) {
          findings.push(
            finding(check, {
              key: `${name}/image/${image}/${i + 1}`,
              file,
              line: i + 1,
              message: `container image ${image} is not pinned by digest`,
              fix: "Append @sha256:<digest> (docker buildx imagetools inspect <image> prints it) and keep the tag for readers",
            })
          );
        }
      });
    }
    return findings;
  },
};

export default check;
