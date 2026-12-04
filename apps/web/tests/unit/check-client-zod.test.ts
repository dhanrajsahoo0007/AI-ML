import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { looksLikeZod, zodChunks } from "../../scripts/check-client-zod.mjs";

describe("check-client-zod (post-build)", () => {
  it("recognises minified zod and nothing else", () => {
    expect(looksLikeZod('let t=r("$ZodObject",(e,n)=>{})')).toBe(true);
    expect(looksLikeZod('switch(e.code){case"invalid_type":break;case"too_small":break}')).toBe(true);
    expect(looksLikeZod('"use strict";let a="invalid_type";')).toBe(false);
    expect(looksLikeZod("(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[1],{1:()=>{}}])")).toBe(false);
  });

  it("lists the chunks that contain zod, in nested folders too", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "client-zod-"));
    try {
      fs.mkdirSync(path.join(dir, "chunks/app"), { recursive: true });
      fs.writeFileSync(path.join(dir, "chunks/1.js"), "let a=1;");
      fs.writeFileSync(path.join(dir, "chunks/app/page.js"), 'class X{static n="$ZodType"}');
      fs.writeFileSync(path.join(dir, "chunks/app/page.js.map"), '"$ZodType"');
      expect(zodChunks(dir).map((f: string) => path.relative(dir, f))).toEqual([path.join("chunks", "app", "page.js")]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
