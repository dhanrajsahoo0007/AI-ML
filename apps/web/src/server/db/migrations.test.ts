import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_DIR } from "./migrate";
import { readJournal } from "./migration-status";
import { appliedEntry, appliedMigrations, pendingMigrations } from "./migrations";

const entries = [
  { idx: 1, when: 200, tag: "0001_b" },
  { idx: 0, when: 100, tag: "0000_a" },
  { idx: 2, when: 300, tag: "0002_c" },
];

describe("migration journal", () => {
  it("lists every SQL file in apps/web/drizzle", () => {
    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => path.basename(f, ".sql"))
      .sort();
    expect(
      readJournal()
        .map((e) => e.tag)
        .sort()
    ).toEqual(files);
  });

  it("pending = entries newer than the newest applied one (drizzle's own rule), oldest first", () => {
    expect(pendingMigrations(null, entries).map((e) => e.tag)).toEqual(["0000_a", "0001_b", "0002_c"]);
    expect(pendingMigrations(200, entries).map((e) => e.tag)).toEqual(["0002_c"]);
    expect(pendingMigrations(300, entries)).toEqual([]);
  });

  it("names the applied entry, or null when unknown", () => {
    expect(appliedEntry(200, entries)?.tag).toBe("0001_b");
    expect(appliedEntry(250, entries)).toBeNull();
    expect(appliedEntry(null, entries)).toBeNull();
  });
});

describe("appliedMigrations", () => {
  it("reads the newest created_at and the count (bigints arrive as strings)", async () => {
    const client = { query: async () => ({ rows: [{ last_applied: "1794598439096", applied: "3" }] }) };
    expect(await appliedMigrations(client)).toEqual({ lastApplied: 1794598439096, count: 3 });
    const empty = { query: async () => ({ rows: [{ last_applied: null, applied: "0" }] }) };
    expect(await appliedMigrations(empty)).toEqual({ lastApplied: null, count: 0 });
  });

  it("reports nothing applied when drizzle never ran, and rethrows anything else", async () => {
    const fail = (code: string) => ({
      query: async () => {
        throw Object.assign(new Error(code), { code });
      },
    });
    expect(await appliedMigrations(fail("42P01"))).toEqual({ lastApplied: null, count: 0 });
    expect(await appliedMigrations(fail("3F000"))).toEqual({ lastApplied: null, count: 0 });
    await expect(appliedMigrations(fail("42501"))).rejects.toThrow("42501");
  });
});
