import Link from "next/link";
import { listRefundRequests, PLANS, RECENT_CLOSED_DAYS } from "@/features/billing";
import { adminPage, formatDateTime, AdminShell, Panel, Table } from "@/features/admin";

// Refund and withdrawal requests (governance hardening A3): open ones first, then those closed in the last 90 days.
// The list shows no note and no customer identity; the note is on the request's own page, whose view is audited.

const PATH = "/admin/refunds";

const KIND_LABELS = { guarantee: "7-day guarantee", withdrawal: "Withdrawal", other: "Other" } as const;

export default async function AdminRefundsPage() {
  const { viewer, data } = await adminPage(PATH, (db) => listRefundRequests(db));
  const open = data.filter((r) => r.status === "open");
  const closed = data.filter((r) => r.status !== "open");
  const columns = [
    { header: "Received", cell: (r: (typeof data)[number]) => formatDateTime(r.createdAt) },
    { header: "Kind", cell: (r: (typeof data)[number]) => KIND_LABELS[r.kind] },
    {
      header: "Guarantee at request",
      cell: (r: (typeof data)[number]) => (r.guaranteeEligible ? "eligible" : "not eligible"),
    },
    { header: "Plan", cell: (r: (typeof data)[number]) => (r.plan ? PLANS[r.plan].label : "unknown") },
    {
      header: "Subscription",
      cell: (r: (typeof data)[number]) =>
        r.subscriptionStatus ? `${r.subscriptionStatus}${r.accessRevoked ? ", access ended" : ""}` : "unknown",
    },
    { header: "Status", cell: (r: (typeof data)[number]) => (r.status === "open" ? "open" : `${r.status}`) },
    {
      header: "",
      cell: (r: (typeof data)[number]) => (
        <Link href={`${PATH}/${r.id}`} prefetch={false} className="text-[14px] underline underline-offset-2">
          {r.status === "open" ? "Open to decide" : "Details"}
          {r.hasNote ? " (has a note)" : ""}
        </Link>
      ),
    },
  ];

  return (
    <AdminShell
      current={PATH}
      title="Refund requests"
      viewer={viewer}
      readOnly={false}
      lead="Requests from Account → Billing. Closing one here only records your decision: issue any refund in the merchant of record's dashboard first."
    >
      <Panel title={`Open (${open.length})`}>
        <Table testId="refunds-open" empty="No open requests." rows={open} rowKey={(r) => r.id} columns={columns} />
      </Panel>
      <Panel title={`Closed in the last ${RECENT_CLOSED_DAYS} days`}>
        <Table testId="refunds-closed" empty="None." rows={closed} rowKey={(r) => r.id} columns={columns} />
      </Panel>
    </AdminShell>
  );
}
