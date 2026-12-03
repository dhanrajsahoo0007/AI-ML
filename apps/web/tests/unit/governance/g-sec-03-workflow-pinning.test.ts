import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-sec-03-workflow-pinning";
import { run, virtualContext } from "./helpers";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const DIGEST = `sha256:${"a".repeat(64)}`;
const good = `name: CI
on: push
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine@${DIGEST}
    container:
      image: semgrep/semgrep@${DIGEST} # 1.184.0
    steps:
      - uses: actions/checkout@${SHA} # v7.0.1
      - uses: ./.github/actions/local
  call:
    uses: ./.github/workflows/ci.yml
`;

describe("G-SEC-03 workflow pinning", () => {
  it("passes for SHA-pinned actions, digest-pinned images and a top-level permissions block", async () => {
    expect(await run(check, virtualContext({ ".github/workflows/ci.yml": good }))).toEqual([]);
  });

  it("fails for a tag-pinned action, an image without a digest and a missing permissions block", async () => {
    const bad = `name: Bad
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    container: node:22
    services:
      db:
        image: postgres:17-alpine
    steps:
      - uses: actions/checkout@v4
      - uses: docker://alpine:3.20
`;
    const findings = await run(check, virtualContext({ ".github/workflows/bad.yml": bad }));
    expect(findings.map((f) => [f.key, f.line])).toEqual([
      ["bad.yml/permissions", 1],
      ["bad.yml/image/node:22/6", 6],
      ["bad.yml/image/postgres:17-alpine/9", 9],
      ["bad.yml/uses/actions/checkout@v4", 11],
      ["bad.yml/image/alpine:3.20/12", 12],
    ]);
  });
});
