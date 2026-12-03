import { route } from "@/features/auth";
import { createRefundRequest, notifyRefundRequest, refundRequestBody } from "@/features/billing";
import { emailSenderFor } from "@/features/email";
import { cloudflareBindings, serverEnv } from "@/server/env";
import { log } from "@/server/log";

// "Request a refund or withdraw from the contract" (T-044) from Account → Billing. Signed-in users only, 5/min per
// user. Records the request (one open request per subscription), then emails the billing address and sends the
// buyer a receipt. It never issues a refund: the owner does that at the merchant of record. A failed email is
// logged (request id only) and the answer is still 200, since the stored row is the record.
export const POST = route({
  auth: "user",
  rateLimit: { name: "refund", by: "user" },
  body: refundRequestBody,
  handler: async ({ auth, body, db }) => {
    const created = await createRefundRequest(db(), { userId: auth.user.id, kind: body.kind, note: body.note });
    let notified = true;
    try {
      await notifyRefundRequest(db(), created, {
        queue: cloudflareBindings()?.EMAIL_QUEUE ?? null,
        sender: () => emailSenderFor({ RESEND_API_KEY: process.env.RESEND_API_KEY }, serverEnv().APP_ENV),
      });
    } catch (err) {
      notified = false;
      log.error("refund request email failed", {
        request: created.id,
        error: err instanceof Error ? err.name : "unknown",
      });
    }
    return {
      id: created.id,
      kind: created.kind,
      createdAt: created.createdAt.toISOString(),
      guaranteeEligible: created.guarantee.eligible,
      notified,
    };
  },
});
