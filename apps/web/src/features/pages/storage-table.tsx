import "server-only";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { z } from "zod";

// The privacy page's cookie and browser-storage table (T-046), generated at build time from the register
// `governance/data-inventory.yaml`, so the page can't drift from what the code sets (G-PR-01 keeps the register
// equal to the code). The privacy MDX writes `<StorageTable />`; page-doc.tsx passes this component to the MDX
// compile. Developer-only keys (`devOnly`) are left out: they are never set on the live site.

const storageSchema = z.object({
  storage: z.array(
    z.looseObject({
      key: z.string().min(1),
      kind: z.enum(["cookie", "localStorage", "sessionStorage"]),
      purpose: z.string().min(1),
      lifetime: z.string().min(1),
      essential: z.boolean(),
      devOnly: z.boolean().optional(),
    })
  ),
});

export interface StorageRow {
  name: string;
  type: string;
  purpose: string;
  lifetime: string;
  necessary: "Yes" | "No";
}

const TYPE_LABELS = { cookie: "Cookie", localStorage: "Local storage", sessionStorage: "Session storage" } as const;

/** The register, from the repository root (the build runs in apps/web; a few tools run from the root). */
export function readDataInventory(cwd: string = process.cwd()): unknown {
  for (const root of [path.resolve(cwd, "../.."), cwd]) {
    const file = path.join(root, "governance", "data-inventory.yaml");
    if (fs.existsSync(file)) return yaml.load(fs.readFileSync(file, "utf8"));
  }
  throw new Error("governance/data-inventory.yaml not found: the privacy page's storage table is built from it");
}

/** The table's rows, in register order. Throws on a register that doesn't parse (fails the build). */
export function storageRows(inventory: unknown = readDataInventory()): StorageRow[] {
  return storageSchema
    .parse(inventory)
    .storage.filter((s) => !s.devOnly)
    .map((s) => ({
      name: s.key,
      type: TYPE_LABELS[s.kind],
      purpose: s.purpose,
      lifetime: s.lifetime,
      necessary: s.essential ? "Yes" : "No",
    }));
}

export function StorageTable() {
  const rows = storageRows();
  return (
    <table data-testid="storage-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Type</th>
          <th>Purpose</th>
          <th>Lifetime</th>
          <th>Strictly necessary</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.type}:${r.name}`}>
            <td>
              <code>{r.name}</code>
            </td>
            <td>{r.type}</td>
            <td>{r.purpose}</td>
            <td>{r.lifetime}</td>
            <td>{r.necessary}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
