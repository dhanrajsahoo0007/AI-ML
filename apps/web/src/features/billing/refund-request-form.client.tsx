"use client";

import { useId, useState } from "react";

// "Request a refund or withdraw from the contract" on Account → Billing (T-044). Posts to
// /api/billing/refund-request, which records the request and emails the billing address and the buyer. Nothing is
// refunded or cancelled here: the owner decides the request and issues any refund at the merchant of record. The
// withdrawal option is the EU online withdrawal function, so its button says "Confirm withdrawal".

const NOTE_MAX = 500;

const KINDS = [
  { value: "guarantee", label: "Refund under the 7-day money-back guarantee" },
  { value: "withdrawal", label: "Withdraw from the contract" },
  { value: "other", label: "Something else (for example a billing error)" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

export function RefundRequestForm({ defaultKind }: { defaultKind: Kind }) {
  const id = useId();
  const [kind, setKind] = useState<Kind>(defaultKind);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ notified: boolean } | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/refund-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(note.trim() ? { kind, note } : { kind }),
      });
      const body = (await res.json().catch(() => ({}))) as { notified?: boolean; error?: { message?: string } };
      if (res.ok) {
        setDone({ notified: body.notified !== false });
        return;
      }
      setError(body.error?.message ?? "Your request couldn't be sent. Please try again in a moment.");
    } catch {
      setError("Your request couldn't be sent. Check your connection and try again.");
    }
    setBusy(false);
  }

  if (done) {
    return (
      <p
        role="status"
        data-testid="refund-request-sent"
        className="mt-4 rounded-xl border border-hairline bg-paper-2 p-4 text-[15px] text-ink"
      >
        We&apos;ve received your request.{" "}
        {done.notified
          ? "A copy is on its way to your email address, and we'll reply there."
          : "We'll reply to your account email address."}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4" data-testid="refund-request-form">
      <fieldset className="space-y-2">
        <legend className="text-[15px] font-medium text-ink">What would you like?</legend>
        {KINDS.map((k) => (
          <label key={k.value} className="flex items-start gap-3 text-[15px] leading-relaxed text-ink">
            <input
              type="radio"
              name={`${id}-kind`}
              value={k.value}
              checked={kind === k.value}
              onChange={() => setKind(k.value)}
              className="mt-1 size-4 shrink-0 accent-[var(--ink)]"
            />
            <span>{k.label}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <label htmlFor={`${id}-note`} className="text-[15px] font-medium text-ink">
          Note (optional)
        </label>
        <textarea
          id={`${id}-note`}
          value={note}
          maxLength={NOTE_MAX}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          aria-describedby={`${id}-note-count`}
          className="mt-1.5 block w-full rounded-xl border border-hairline bg-paper p-3 text-[15px] text-ink"
        />
        <p id={`${id}-note-count`} className="mt-1 text-[13px] text-muted-foreground">
          {note.length} of {NOTE_MAX} characters
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-hairline bg-paper-2 p-4 text-[15px] text-ink">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="inline-flex rounded-full bg-ink px-5 py-3 text-sm font-medium text-paper hover:bg-primary disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Sending…" : kind === "withdrawal" ? "Confirm withdrawal" : "Send request"}
      </button>
    </form>
  );
}
