import { notFound } from "next/navigation";
import { PLANS, refundRequestDetail } from "@/features/billing";
import { adminPage, formatDateTime, AdminShell, Panel } from "@/features/admin";
import { RefundCloseActions } from "@/features/admin/refund-close.client";

// One refund or withdrawal request with the buyer's note (governance hardening A3). The view is written to
// audit_log with the request id; an open request can be closed as refunded, declined or closed. Closing never
// issues a refund.

const LIST = "/admin/refunds";

export default async function AdminRefundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `${LIST}/${id}`;
  const { viewer, data: row } = await adminPage(path, (db) => refundRequestDetail(db, id), { refundRequest: id });
  if (!row) notFound();

  const facts: [string, string][] = [
    ["Received", formatDateTime(row.createdAt)],
    ["Kind", row.kind],
    ["Guarantee when requested", row.guaranteeEligible ? "eligible" : "not eligible"],
    ["Plan", row.plan ? PLANS[row.plan].label : "unknown"],
    [
      "Subscription",
      row.subscriptionStatus ? `${row.subscriptionStatus}${row.accessRevoked ? ", access ended" : ""}` : "unknown",
    ],
    ["Provider subscription", row.providerSubscriptionId ?? "unknown"],
    ["Billing address emailed", row.notified ? "yes" : "not yet"],
    ["Status", row.status === "open" ? "open" : `${row.status}, ${formatDateTime(row.closedAt)}`],
  ];

  return (
    <AdminShell current={LIST} title="Refund request" viewer={viewer} readOnly={false}>
      <Panel title="Request">
        <dl data-testid="refund-request-facts" className="grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-[14rem_1fr]">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Note from the buyer">
        <p data-testid="refund-request-note" className="whitespace-pre-wrap text-[15px] text-ink">
          {row.note ?? "No note."}
        </p>
      </Panel>
      {row.status === "open" && (
        <Panel
          title="Decide"
          note="Issue any refund in the merchant of record's dashboard first. Closing here records the decision only."
        >
          <RefundCloseActions id={row.id} path={path} />
        </Panel>
      )}
    </AdminShell>
  );
}
