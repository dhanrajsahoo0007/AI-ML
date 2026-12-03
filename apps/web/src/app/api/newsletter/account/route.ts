import { z } from "zod";
import {
  newsletterRoute,
  newsletterDeps,
  newsletterHref,
  newsletterStore,
  accountStatus,
  subscribeWithAccount,
  unsubscribeAccount,
  pushNewsletterSync,
} from "@/features/newsletter";
import { assertFeatureOn } from "@/server/http";

// The signed-in user's newsletter subscription (plan §15.2 step 5).
//   GET   {signedIn: false} for signed-out visitors (no database work), else {signedIn, email, status}. The
//         sign-up form asks this to offer "Subscribe with your account".
//   POST  {action: "subscribe" | "unsubscribe"}: one click, no double opt-in (Google verified the address).

export const dynamic = "force-dynamic";

export const GET = newsletterRoute({
  auth: "optional",
  rateLimit: { name: "emailLink", by: "user" },
  handler: async ({ auth, db }) => {
    if (!auth) return { signedIn: false };
    return { signedIn: true, ...(await accountStatus(newsletterStore(db), auth.user)) };
  },
});

const body = z.object({
  action: z.enum(["subscribe", "unsubscribe"]),
  source: z.enum(["account", "archive", "issue"]).default("account"),
});

export const POST = newsletterRoute({
  auth: "user",
  body,
  rateLimit: { name: "account", by: "user" },
  handler: async ({ auth, body, db, request }) => {
    if (body.action === "subscribe") assertFeatureOn("newsletter-signup");
    const result =
      body.action === "subscribe"
        ? await subscribeWithAccount(newsletterDeps(newsletterHref()!, db), auth.user, {
            source: body.source,
            country: request.headers.get("cf-ipcountry"),
          })
        : await unsubscribeAccount(newsletterStore(db), auth.user);
    await pushNewsletterSync(db);
    return { signedIn: true, ...result };
  },
});
