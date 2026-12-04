---
name: add-api-route
description: Use when adding or changing an HTTP endpoint under apps/web/src/app/api (any route.ts handler), or anything that reads or writes user data at request time.
---

# Add an API route

Background: `apps/web/src/server/http.ts` (the wrapper) and `apps/web/src/features/auth/AGENTS.md`.

1. **Only API routes touch the database.** If a page needs user data, the page stays static and a client island
   calls the API. Never query from a page, layout or middleware.

2. **Always wrap with `route`** from `@/features/auth` (the session-bound `createRoute()`). It gives the Origin
   check on state-changing methods, auth/role, the rate-limit hook, a strict zod body, `no-store`, a uniform error
   shape and a per-request `db()`.
   - Good:
     ```ts
     import { z } from "zod";
     import { route } from "@/features/auth";

     export const POST = route({
       auth: "user",
       body: z.object({ contentKey: contentKeySchema }),
       rateLimit: { name: "progress", by: "user" },
       handler: async ({ auth, body, db }) => {
         await setProgress(db(), auth.user.id, body.contentKey, "complete", true);
         return { ok: true };
       },
     });
     ```
   - Bad: `export async function POST(req: Request) { const body = await req.json(); ... }`

3. **Choose the auth level deliberately:** `none`, `optional`, `user` or `admin`. Admin checks happen on the server
   for every request; never trust a client flag. Sensitive actions also check `isFreshSession()`.

4. **Rate-limit every route** with a named limit (`RATE_LIMITS` in `apps/web/src/server/rate-limit.ts`). A new name
   needs a matching `ratelimits` binding in every environment of `apps/web/wrangler.jsonc` (the test in
   `apps/web/src/server/rate-limit.test.ts` fails otherwise). Key it `by: "user"` when signed in, else `"ip"`.
   Limits apply everywhere: the Workers binding on Cloudflare, a per-isolate memory counter elsewhere.

5. **Zod for every input**: body (made strict by the wrapper), query and params. No `any`, no unchecked casts.
   Keep the schema in a server module (the route file or the feature): never import zod into a module that browser
   code imports, not even for a shared type (`apps/web/tests/unit/client-no-zod.test.ts` fails; zod in the browser
   costs bundle size and breaks the enforced CSP).

6. **GET never changes state.** Use POST/PUT/PATCH/DELETE for writes (link scanners and prefetchers issue GETs).
   Writes are behind the `api-writes` kill switch automatically (`FEATURES_KILL`,
   `apps/web/src/server/features-kill.ts`). A route that belongs to a killable feature (checkout, sign-in,
   newsletter sign-up) declares it with `feature:`, so the owner can switch it off with `FEATURES_KILL` without a
   deploy; `killable: false` only for a write that must work during an incident (the one-click unsubscribe).

7. **Errors:** throw `HttpError(status, code, message)`; never return stack traces or echo secrets. Log through
   `apps/web/src/server/log.ts` with ids, never emails, cookies or tokens.

8. **Register every new piece of personal data and every new host in the same change.** A new table or column of
   user data, cookie, browser-storage key (`tts_…`) or outbound host (a `fetch` to a new API, a new script or image
   origin) goes into `governance/data-inventory.yaml` (with purpose, retention and what account deletion does) or
   `governance/vendors.yaml`, and onto the privacy page, in the same PR (checks G-PR-01, G-PR-02, G-PR-03;
   `.claude/skills/change-legal-or-privacy/SKILL.md`). A new table also needs `.claude/skills/add-migration/SKILL.md`.
   - Bad: a route that sets a new `tts_hint` cookie, with the inventory "to follow"

9. **Business logic lives in the feature**, not in the route file: the handler parses and calls a function you can test
   with `createTestDatabase()` (`apps/web/src/server/db/testing.ts`).

10. **Nothing premium leaks:** never return premium content to a non-entitled caller; entitlement comes from the
   database (or a verified `tts_ent`), never from a request parameter or checkout redirect.

11. **Tests:** a unit/integration test for the feature function and the route's auth and validation, plus an E2E
    case if a page uses it. A bug fix includes the test that would have caught it. Then `npm run check:governance`.
