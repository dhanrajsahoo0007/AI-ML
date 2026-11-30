import type { SequenceSpec } from "@/components/diagrams/types";

// Two payments racing on one balance, as the grader runs it
// (checks.test_concurrency.TestRaces.test_two_payments_racing_on_one_sender_cannot_overdraw): noor has 30.00 and two
// threads each pay 20.00, one to tomas, one to wren. The gate clock holds the first payment when it asks for the time;
// the second runs meanwhile; then the first is let go (after the second finishes, or after 0.2 s).
// Step 1 is trap t2, which locks only the writes: both payments pass the balance check before either writes, so both
// say ok and noor ends at -10.00 (the check fails with ['ok', 'ok'] != ['insufficient_funds', 'ok']).
// Step 2 is solution/app.py: pay() takes one lock before the check and holds it through the clock read and both
// writes, so the second payment waits, then sees 10.00 and is refused.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "Two payments racing on one balance",
  width: 880,
  lanes: [
    { id: "a", label: "Payment A", icon: "workers", tone: "teal" },
    { id: "b", label: "Payment B", icon: "workers", tone: "blue" },
    { id: "app", label: "PaymentsApp", icon: "lock", tone: "green" },
    { id: "clock", label: "Gate clock", icon: "clock", tone: "orange" },
  ],
  messages: [
    { from: "a", to: "app", label: "pay 20.00 to tomas" },
    { from: "app", to: "app", label: "check 30.00 >= 20.00, no lock" },
    { from: "app", to: "clock", label: "now(): the gate holds A" },
    { from: "b", to: "app", label: "pay 20.00 to wren" },
    { from: "app", to: "app", label: "check 30.00 >= 20.00, no lock" },
    { from: "app", to: "b", label: "ok: lock, write, 10.00 left", kind: "return" },
    { from: "clock", to: "app", label: "release A (B is done)", kind: "return" },
    { from: "app", to: "a", label: "ok: lock, write, -10.00 left", kind: "return" },
    { from: "a", to: "app", label: "pay 20.00: lock first, then check", step: 2 },
    { from: "app", to: "clock", label: "now(): A waits, lock held", step: 2 },
    { from: "b", to: "app", label: "pay 20.00: waits for the lock", step: 2 },
    { from: "clock", to: "app", label: "release A after 0.2 s", kind: "return", step: 2 },
    { from: "app", to: "a", label: "ok: two entries, 10.00 left", kind: "return", step: 2 },
    { from: "app", to: "app", label: "B: check 10.00 >= 20.00 fails", step: 2 },
    { from: "app", to: "b", label: "insufficient_funds", kind: "return", step: 2 },
  ],
  notes: [
    { lane: "app", text: "two oks: noor at -10.00", step: 1, at: 7.5 },
    { lane: "app", text: "one ok, one refused: noor at 10.00", step: 2, at: 14.5 },
  ],
  steps: [
    { title: "Lock around the writes only (trap t2): both pass the check" },
    { title: "Check, clock and writes under one lock (the reference)", covers: "No overdraft" },
  ],
};

export default spec;
