import { appVersion, readEdgeEnv } from "./env";
import { SMOKE_KEY_HEADER, smokeKeyMatches } from "./host-guard";

// GET /api/health → {status, version, env, region} (plan §7.8), mounted at src/app/api/health/route.ts. The deploy
// smoke test reads `version` to prove the new Worker version is live. This plain check never touches the database.
//
// `?deep=1` with the deploy smoke key (`x-smoke-key` = SMOKE_KEY, the same constant-time compare as the host
// guard) also pings the database and reports the applied migration (src/server/deep-health.ts, governance T-052).
// Without a valid key the parameter is ignored: anyone may call the plain check, nobody else can make the Worker
// open database connections through it.

interface Health {
  status: "ok";
  version: string;
  env: string;
  /** Cloudflare data centre (colo) that served the request, from the `cf-ray` header; null off Cloudflare. */
  region: string | null;
}

export function health(request: Request, env = readEdgeEnv()): Health {
  return {
    status: "ok",
    version: appVersion(env),
    env: env.APP_ENV,
    region: coloFromRay(request.headers.get("cf-ray")),
  };
}

/** Whether this request asked for the deep check and presented the smoke key. */
export function wantsDeepHealth(request: Request, env: { SMOKE_KEY?: string } = readEdgeEnv()): boolean {
  if (new URL(request.url).searchParams.get("deep") !== "1") return false;
  return smokeKeyMatches(env.SMOKE_KEY, request.headers.get(SMOKE_KEY_HEADER));
}

export function healthHandler(request: Request): Response {
  return Response.json(health(request), {
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

/** `cf-ray: 8c1f2a3b4c5d6e7f-SIN` → "SIN". */
export function coloFromRay(ray: string | null): string | null {
  const match = ray?.match(/-([A-Z]{3})$/);
  return match ? match[1] : null;
}
