import { authConfig, authFor, route } from "@/features/auth";
import { notFound, notFoundRoute } from "@/server/http";

// Test-login provider (plan §12.3), local, test and preview only: POST {userKey} with the x-test-login-key header
// creates a real session for a seeded user. Production and staging builds inline APP_ENV, so they export the plain
// 404 handler and the test-login code is dead (asserted for production by tests/e2e/auth.spec.ts; T-061).
export const POST =
  process.env.APP_ENV === "production" || process.env.APP_ENV === "staging"
    ? notFoundRoute
    : route({
        rateLimit: { name: "test", by: "ip" },
        feature: "sign-in",
        handler: async ({ request, db }) => {
          if (!authConfig().testLogin) throw notFound();
          // Forward to the Better Auth plugin endpoint, which checks the key and sets the session cookies.
          const forwarded = new Request(new URL("/api/auth/test/login", request.url), {
            method: "POST",
            headers: request.headers,
            body: await request.text(),
          });
          return authFor(request, db).handler(forwarded);
        },
      });
