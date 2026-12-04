import { assertAdminAction } from "@/features/admin";
import { route } from "@/features/auth";
import { closeRefundRequest, closeRefundRequestBody } from "@/features/billing";

// Closes a refund or withdrawal request as refunded, declined or closed (governance hardening A3), from
// /admin/refunds/<id>. Admins only (the wrapper answers 401 or 403 to everyone else), a sign-in within the last 10
// minutes as for every admin page, 5/min per user (the `refund` limit). It only records the decision and writes it
// to audit_log: it never issues a refund, cancels a subscription or emails anyone.
export const POST = route({
  auth: "admin",
  rateLimit: { name: "refund", by: "user" },
  body: closeRefundRequestBody,
  handler: async ({ auth, body, db }) => {
    await assertAdminAction(db(), auth, `refund_request:${body.id}`);
    const closed = await closeRefundRequest(db(), { id: body.id, status: body.status, actor: auth.user.id });
    return { id: closed.id, status: closed.status, closedAt: closed.closedAt.toISOString() };
  },
});
