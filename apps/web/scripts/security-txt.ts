import fs from "node:fs";
import path from "node:path";
import { securityTxt } from "../src/config/security-txt";

// Writes public/.well-known/security.txt from src/config/business.ts (governance T-063). Run after changing the
// security contact, the domain or the expiry: `npm run security-txt -w web`.

const file = path.join(process.cwd(), "public", ".well-known", "security.txt");
fs.writeFileSync(file, securityTxt());
console.log(`security-txt: wrote ${path.relative(process.cwd(), file)}`);
