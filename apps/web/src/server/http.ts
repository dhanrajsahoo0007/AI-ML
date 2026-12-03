import "server-only";
import { z } from "zod";
import { createDb, type Db, type DbHandle } from "./db/client";
import { FEATURE_RETRY_AFTER_SEC, featureKilled, featureKilledMessage, type KillableFeature } from "./features-kill";
import { log } from "./log";
import { bindingRateLimiter, type RateLimiter, type RateLimitName } from "./rate-limit";

export type { RateLimitName } from "./rate-limit";

// The one wrapper every API route handler goes through (plan §11.6):
// - the runtime feature kill switch (FEATURES_KILL, server/features-kill.ts): a route's `feature`, and
//   `api-writes` for every state-changing request, answer 503 before any session, body or database work
// - an Origin allow-list check on state-changing methods (CSRF); GET never changes state
// - auth / role check
// - rate limits (server/rate-limit.ts: the Workers Rate Limiting binding, memory fallback off Cloudflare)
// - zod body parsing that rejects unknown fields
// - `Cache-Control: no-store` on every response
// - a uniform error shape `{ error: { code, message }, requestId }` with no stack traces
// - one database handle per request, opened lazily and always closed
//
// `server/` must not import `features/`, so the session lookup and the allowed origins are injected:
// features/auth binds them with `createRoute()` and exports the ready `route`. App routes import that one.

// ── Errors ───────────────────────────────────────────────────────────────────────────────────────────────────

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string = code,
    readonly details?: unknown,
    /** Extra response headers (Retry-After on a 429). */
    readonly headers?: Record<string, string>
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound = () => new HttpError(404, "not_found", "Not found");

/** Throws the uniform 503 (with Retry-After) while FEATURES_KILL names `feature`. For checks a handler makes itself. */
export function assertFeatureOn(feature: KillableFeature): void {
  if (featureKilled(feature)) {
    throw new HttpError(
      503,
      "feature_unavailable",
      featureKilledMessage(feature),
      { feature },
      {
        "Retry-After": String(FEATURE_RETRY_AFTER_SEC),
      }
    );
  }
}

// ── Sessions (injected) ──────────────────────────────────────────────────────────────────────────────────────

export interface RequestUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "user" | "admin";
}

export interface RequestSessionInfo {
  user: RequestUser;
  session: { id: string; userId: string; createdAt: Date; expiresAt: Date };
}

export interface SessionLookup {
  info: RequestSessionInfo | null;
  /** Set-Cookie headers the lookup produced (a sliding-expiry refresh); copied onto the response. */
  setCookies?: string[];
}

export interface RouteDeps {
  getSession(request: Request, db: () => Db): Promise<SessionLookup>;
  /** Exact origins (`https://example.com`) or host wildcards (`https://*.example.workers.dev`). */
  allowedOrigins(): readonly string[];
  /** Turns library errors (for example Better Auth's APIError) into HttpErrors; null when it isn't one. */
  mapError?(err: unknown): HttpError | null;
}

// ── Rate limiting ────────────────────────────────────────────────────────────────────────────────────────────
// server/rate-limit.ts: the Workers Rate Limiting binding of each named limit, or a per-isolate memory counter
// where the Worker has no binding (`next start`, tests). Always on: a route with a `rateLimit` option is limited.

const defaultLimiter = bindingRateLimiter();
let rateLimiter: RateLimiter = defaultLimiter;

/** Tests only: swap the limiter; `null` restores the default (binding or memory). */
export function setRateLimiter(limiter: RateLimiter | null): void {
  rateLimiter = limiter ?? defaultLimiter;
}

/** Counts one request against `name` for `key` (for limits a route applies itself, like the newsletter's). */
export function checkRateLimit(name: RateLimitName, key: string) {
  return rateLimiter.limit({ name, key });
}

/** Counts one request against `name` for `key`; throws the uniform 429 (with Retry-After) when over. */
async function enforceRateLimit(name: RateLimitName, key: string): Promise<void> {
  const decision = await checkRateLimit(name, key);
  if (!decision.success) {
    throw new HttpError(429, "rate_limited", "Too many requests, try again shortly", undefined, {
      "Retry-After": String(decision.retryAfterSeconds ?? 60),
    });
  }
}

// ── Origin check ─────────────────────────────────────────────────────────────────────────────────────────────

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function originAllowed(origin: string | null, allowed: readonly string[]): boolean {
  if (!origin || origin === "null") return false;
  return allowed.some((pattern) => {
    if (!pattern.includes("*")) return pattern === origin;
    const re = new RegExp(`^${pattern.split("*").map(escapeRegExp).join("[a-z0-9-]+")}$`, "i");
    return re.test(origin);
  });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Responses ────────────────────────────────────────────────────────────────────────────────────────────────

// JSON-serialisable handler results (Dates become ISO strings).
type Json = string | number | boolean | null | Date | Json[] | { [key: string]: Json | undefined };

const MAX_BODY_BYTES = 64 * 1024;

function errorResponse(err: HttpError, requestId: string): Response {
  const body: { error: { code: string; message: string; details?: unknown }; requestId: string } = {
    error: { code: err.code, message: err.message },
    requestId,
  };
  if (err.details !== undefined) body.error.details = err.details;
  return Response.json(body, { status: err.status, headers: err.headers });
}

function finalize(response: Response, requestId: string, setCookies: readonly string[] = []): Response {
  let res = response;
  try {
    res.headers.set("cache-control", "no-store");
  } catch {
    // Immutable headers (a fetched Response): copy it.
    res = new Response(response.body, response);
    res.headers.set("cache-control", "no-store");
  }
  res.headers.set("x-request-id", requestId);
  for (const cookie of setCookies) res.headers.append("set-cookie", cookie);
  return res;
}

// ── route() ──────────────────────────────────────────────────────────────────────────────────────────────────

export type AuthLevel = "none" | "optional" | "user" | "admin";

export interface RateLimitOption {
  name: RateLimitName;
  by: "ip" | "user";
}

// The body schema is any zod object; the wrapper makes it strict.
type BodySchema = z.ZodObject;

type SessionFor<A extends AuthLevel> = A extends "user" | "admin" ? RequestSessionInfo : RequestSessionInfo | null;

export interface HandlerContext<S extends BodySchema | undefined, A extends AuthLevel> {
  request: Request;
  requestId: string;
  params: Record<string, string | string[] | undefined>;
  body: S extends BodySchema ? z.output<S> : undefined;
  auth: SessionFor<A>;
  /** The request's database handle, opened on first use. */
  db(): Db;
  /** Set-Cookie headers to add to the response (for example to clear the auth cookies). */
  setCookies: string[];
  ip: string | null;
}

export interface RouteOptions<S extends BodySchema | undefined, A extends AuthLevel> {
  auth?: A;
  /**
   * The Origin allow-list check on state-changing methods (default true). Set `false` only for endpoints that
   * authenticate the request some other way and are called server to server, such as payment webhooks
   * (signature-checked); they never act on a browser's cookies.
   */
  origin?: boolean;
  body?: S;
  /**
   * The named limit (server/rate-limit.ts) and its key: the user ID (falling back to the IP when signed out) or the
   * client IP. A function picks the limit per request (e.g. sign-in paths vs. the rest of /api/auth/*); null skips.
   */
  rateLimit?: RateLimitOption | ((request: Request) => RateLimitOption | null);
  /**
   * The kill-switch feature(s) this route belongs to (server/features-kill.ts): while FEATURES_KILL names one, the
   * route answers 503 with Retry-After. A function picks per request (e.g. only the sign-in paths of /api/auth/*).
   */
  feature?: KillableFeature | readonly KillableFeature[] | ((request: Request) => KillableFeature | null);
  /**
   * `false` exempts the route's state-changing requests from the `api-writes` kill switch. Only for requests that
   * must work during an incident, like the one-click unsubscribe (default true).
   */
  killable?: boolean | ((request: Request) => boolean);
  handler(ctx: HandlerContext<S, A>): Promise<Response | Json | void> | Response | Json | void;
}

/** A route that doesn't exist in this build: always the uniform 404, with no config, session or DB work. */
export const notFoundRoute: NextRouteHandler = async (request) => {
  const requestId = request.headers.get("cf-ray") ?? crypto.randomUUID();
  return finalize(errorResponse(notFound(), requestId), requestId);
};

export type NextRouteHandler = (
  request: Request,
  context: { params: Promise<Record<string, string | string[] | undefined>> }
) => Promise<Response>;

function logError(requestId: string, request: Request, err: unknown) {
  // Through log.ts, so values inside error messages (Postgres repeats emails in `Key (email)=(…)`) are redacted.
  log.error("api_error", {
    request_id: requestId,
    method: request.method,
    route: new URL(request.url).pathname,
    error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
  });
}

async function readJsonBody(request: Request, schema: BodySchema): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, "unsupported_media_type", "Send the body as application/json");
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "body_too_large", "The request body is too large");
  }
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "invalid_json", "The request body is not valid JSON");
  }
  const parsed = schema.strict().safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      400,
      "invalid_body",
      "The request body is invalid",
      parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    );
  }
  return parsed.data;
}

export function createRoute(deps: RouteDeps) {
  return function route<S extends BodySchema | undefined = undefined, A extends AuthLevel = "none">(
    options: RouteOptions<S, A>
  ): NextRouteHandler {
    const level: AuthLevel = options.auth ?? "none";

    return async (request, context) => {
      const requestId = request.headers.get("cf-ray") ?? crypto.randomUUID();
      let handle: DbHandle | null = null;
      const db = () => (handle ??= createDb({ label: new URL(request.url).pathname })).db;
      const setCookies: string[] = [];

      try {
        const features = typeof options.feature === "function" ? options.feature(request) : options.feature;
        for (const feature of [features ?? []].flat()) assertFeatureOn(feature);
        const killable = typeof options.killable === "function" ? options.killable(request) : options.killable;
        if (killable !== false && STATE_CHANGING.has(request.method)) assertFeatureOn("api-writes");

        if (
          options.origin !== false &&
          STATE_CHANGING.has(request.method) &&
          !originAllowed(request.headers.get("origin"), deps.allowedOrigins())
        ) {
          throw new HttpError(403, "bad_origin", "Cross-origin request refused");
        }

        const limit = typeof options.rateLimit === "function" ? options.rateLimit(request) : options.rateLimit;
        let auth: RequestSessionInfo | null = null;
        const needsSession = level !== "none" || limit?.by === "user";
        if (needsSession) {
          const lookup = await deps.getSession(request, db);
          auth = lookup.info;
          setCookies.push(...(lookup.setCookies ?? []));
          if ((level === "user" || level === "admin") && !auth) {
            throw new HttpError(401, "unauthenticated", "Sign in to continue");
          }
          if (level === "admin" && auth?.user.role !== "admin") {
            throw new HttpError(403, "forbidden", "You don't have access to this");
          }
        }

        const ip = request.headers.get("cf-connecting-ip");
        if (limit) {
          await enforceRateLimit(
            limit.name,
            limit.by === "user" && auth ? `user:${auth.user.id}` : `ip:${ip ?? "unknown"}`
          );
        }

        const body = (options.body ? await readJsonBody(request, options.body) : undefined) as HandlerContext<
          S,
          A
        >["body"];
        const params = (await context?.params) ?? {};

        const result = await options.handler({
          request,
          requestId,
          params,
          body,
          auth: auth as SessionFor<A>,
          db,
          setCookies,
          ip,
        });
        const response =
          result instanceof Response
            ? result
            : result === undefined
              ? new Response(null, { status: 204 })
              : Response.json(result);
        return finalize(response, requestId, setCookies);
      } catch (err) {
        const known = err instanceof HttpError ? err : (deps.mapError?.(err) ?? null);
        // A kill-switch 503 is intended, not an error worth a log line per request.
        if (!known || (known.status >= 500 && known.code !== "feature_unavailable")) logError(requestId, request, err);
        return finalize(
          errorResponse(known ?? new HttpError(500, "internal_error", "Something went wrong"), requestId),
          requestId
        );
      } finally {
        if (handle) await (handle as DbHandle).close().catch(() => {});
      }
    };
  };
}
