import { healthHandler, wantsDeepHealth } from "@/server/edge/health";

// GET /api/health → {status, version, env, region}; the deploy smoke test reads `version` (plan §7.8). The plain
// check never touches the database. `?deep=1` with a valid `x-smoke-key` also pings the database and reports the
// applied migration (governance T-052); the database module is loaded only then.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!wantsDeepHealth(request)) return healthHandler(request);
  const { deepHealthHandler } = await import("@/server/deep-health");
  return deepHealthHandler(request);
}
