import type { SequenceSpec } from "@/components/diagrams/types";

// SUP-2291 on the fake network, from `python3 -m kettle.system`: ticket SUP-2291, order K-10482, 39.84 in full.
// Step 1 is the starter. The first POST reaches payments, which commits rf_0001; the answer is lost after the
// 2-second timeout; the client sleeps 0.5 s, sets requested_at to the clock again and so sends a new key
// (...:1794945130000, then ...:1794945132500, 2,500 ms apart). Payments sees a new key and commits rf_0002.
// Step 2 is the starter with only the key fixed (we ran it in a copy): payments replays rf_0001 with a 200, the
// client treats anything but 201 as an error, and the ticket closes as refund_failed while the money has moved.
// Step 3 is solution/: one key per ticket, and 200 counts as success.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "SUP-2291: commit, lost answer, retry with a new key",
  width: 880,
  lanes: [
    { id: "support", label: "Order-support", icon: "server", tone: "teal" },
    { id: "client", label: "PaymentsClient", icon: "api", tone: "teal" },
    { id: "net", label: "Fake network", icon: "router", tone: "orange" },
    { id: "pay", label: "Payments", icon: "ledger", tone: "violet" },
  ],
  messages: [
    { from: "support", to: "client", label: "refund 39.84 for SUP-2291" },
    { from: "client", to: "net", label: "attempt 1, key ...:1794945130000" },
    { from: "net", to: "pay", label: "POST /refunds" },
    { from: "pay", to: "net", label: "201 rf_0001", kind: "return" },
    { from: "net", to: "client", label: "answer lost after 2 s", kind: "timeout" },
    { from: "client", to: "client", label: "sleep 0.5 s, requested_at = now" },
    { from: "client", to: "net", label: "attempt 2, key ...:1794945132500" },
    { from: "net", to: "pay", label: "POST /refunds, new key" },
    { from: "pay", to: "client", label: "201 rf_0002", kind: "return" },
    { from: "client", to: "support", label: "refund.done rf_0002", kind: "return" },
    { from: "client", to: "net", label: "attempt 2, same key as attempt 1", step: 2 },
    { from: "pay", to: "client", label: "200: replay of rf_0001", kind: "return", step: 2 },
    { from: "client", to: "support", label: "PaymentsError(200, unexpected)", kind: "return", step: 2 },
    { from: "client", to: "net", label: "attempt 2, key rf:K-10482:SUP-2291", step: 3 },
    { from: "pay", to: "client", label: "200: replay of rf_0001", kind: "return", step: 3 },
    { from: "client", to: "support", label: "succeeded, rf_0001", kind: "return", step: 3 },
  ],
  notes: [
    { lane: "pay", text: "rf_0001 committed", at: 3.5 },
    { lane: "pay", text: "two refunds of 39.84", at: 8.5 },
    { lane: "support", text: "ticket closed as refund_failed; the money moved", step: 2, at: 12.5 },
    { lane: "pay", text: "one refund in the ledger", step: 3, at: 15.5 },
  ],
  steps: [
    { title: "The starter: the retry carries a new key, so payments refunds twice" },
    { title: "Fix only the key: the replay comes back as a failure" },
    { title: "The fix: one key per ticket, and 200 is success" },
  ],
};

export default spec;
