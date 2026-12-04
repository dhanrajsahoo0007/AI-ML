"use client";

import { useState } from "react";

// The close buttons on /admin/refunds/<id> (governance hardening A3). Posts to /api/admin/refund-requests, which
// only records the decision; the refund itself is issued in the merchant of record's dashboard. A stale admin
// sign-in is sent to the re-auth page and back. No zod here: browser code never imports it.

const DECISIONS = [
  { status: "refunded", label: "Close as refunded", confirm: "Refunded at the merchant of record already?" },
  { status: "declined", label: "Close as declined", confirm: "Decline this request?" },
  { status: "closed", label: "Close (no refund needed)", confirm: "Close this request without a refund?" },
] as const;

export function RefundCloseActions({ id, path }: { id: string; path: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function close(status: (typeof DECISIONS)[number]["status"], confirmText: string) {
    if (busy || !window.confirm(confirmText)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/refund-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
      if (res.ok) {
        window.location.reload();
        return;
      }
      if (body.error?.code === "reauth_required") {
        window.location.assign(`/sign-in?reauth=1&callbackURL=${encodeURIComponent(path)}`);
        return;
      }
      setMessage(body.error?.message ?? "The request could not be closed. Try again in a moment.");
    } catch {
      setMessage("The request could not be closed. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3" data-testid="refund-close-actions">
      <div className="flex flex-wrap gap-2">
        {DECISIONS.map((d) => (
          <button
            key={d.status}
            type="button"
            disabled={busy}
            onClick={() => close(d.status, d.confirm)}
            className="rounded-full border border-hairline px-4 py-2 text-[14px] text-ink transition-colors hover:bg-paper-2 disabled:opacity-50"
          >
            {d.label}
          </button>
        ))}
      </div>
      {message && (
        <p role="alert" className="text-[14px] text-red-700 dark:text-red-400">
          {message}
        </p>
      )}
    </div>
  );
}
