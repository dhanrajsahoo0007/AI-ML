import "server-only";
import { isAPIError } from "better-auth/api";
import type { Db } from "@/server/db/client";
import {
  createRoute,
  HttpError,
  type RateLimitOption,
  type RequestSessionInfo,
  type SessionLookup,
} from "@/server/http";
import type { KillableFeature } from "@/server/features-kill";
import { authConfig } from "./config";
import { createAuth, type Auth } from "./server";

// Binds the server/http route() wrapper to Better Auth sessions and the trusted origins. App routes import
// `route` from "@/features/auth".

// One Better Auth instance per request, shared by the wrapper's session lookup and the handler.
const perRequest = new WeakMap<Request, Auth>();

export function authFor(request: Request, db: () => Db): Auth {
  let auth = perRequest.get(request);
  if (!auth) {
    auth = createAuth(db());
    perRequest.set(request, auth);
  }
  return auth;
}

type SessionResult = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

export function toSessionInfo(result: SessionResult): RequestSessionInfo {
  const u = result.user as SessionResult["user"] & { role?: string | null };
  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      image: u.image ?? null,
      role: u.role === "admin" ? "admin" : "user",
    },
    session: {
      id: result.session.id,
      userId: result.session.userId,
      createdAt: new Date(result.session.createdAt),
      expiresAt: new Date(result.session.expiresAt),
    },
  };
}

async function getSession(request: Request, db: () => Db): Promise<SessionLookup> {
  // Signed-out requests never build Better Auth or open a connection.
  if (!/(?:^|;\s*)(?:__Secure-)?tts\.session_token=/.test(request.headers.get("cookie") ?? "")) return { info: null };
  const auth = authFor(request, db);
  // API routes always read the database (no cookie cache), so revoked sessions stop working at once.
  const { headers, response } = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
    returnHeaders: true,
  });
  return { info: response ? toSessionInfo(response) : null, setCookies: headers.getSetCookie() };
}

function mapError(err: unknown): HttpError | null {
  if (!isAPIError(err)) return null;
  const body = (err as { body?: { code?: string; message?: string } }).body;
  return new HttpError(
    err.statusCode,
    (body?.code ?? String(err.status)).toLowerCase(),
    body?.message ?? "Request failed"
  );
}

export const route = createRoute({
  getSession,
  allowedOrigins: () => authConfig().trustedOrigins,
  mapError,
});

// Starting a sign-in and the OAuth callback (plan §11.6: 10/min/IP); everything else under /api/auth/*.
const SIGN_IN_PATH = /^\/api\/auth\/(?:sign-in|callback|oauth2)(?:\/|$)/;

/** The kill-switch feature of a Better Auth request: `sign-in` for the sign-in paths (FEATURES_KILL, T-054). */
export function authKillFeature(request: Request): KillableFeature | null {
  return SIGN_IN_PATH.test(new URL(request.url).pathname) ? "sign-in" : null;
}

/** Signing out stays possible while `api-writes` is killed: it only ends a session (and clears the cookies). */
export function authWritesKillable(request: Request): boolean {
  return new URL(request.url).pathname !== "/api/auth/sign-out";
}

/** The rate limit of a Better Auth request: `auth` for sign-in paths, `session` for the rest (both per IP). */
export function authRateLimit(request: Request): RateLimitOption {
  return { name: SIGN_IN_PATH.test(new URL(request.url).pathname) ? "auth" : "session", by: "ip" };
}
