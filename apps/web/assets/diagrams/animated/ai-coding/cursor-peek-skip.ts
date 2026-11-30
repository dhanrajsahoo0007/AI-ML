import type { SequenceSpec } from "@/components/diagrams/types";

// RK-41 in the starter's rowkit/cursor.py, on a cursor over three rows (tr-000, tr-001, tr-002), as in
// checks/test_part1.py. __next__ is peek() then fetch_one(). peek() pulls a row into the lookahead slot; fetch_one()
// pulls a fresh row from the source and empties the slot, so the peeked row is lost. Our run of the starter: three rows
// give ['tr-001', None]. Step 3 is the fix in solution/rowkit/cursor.py: every consuming read takes the slot first.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "RK-41: a loop over three rows",
  width: 800,
  lanes: [
    { id: "loop", label: "for loop", icon: "refresh-cw", tone: "neutral" },
    { id: "cursor", label: "Cursor", icon: "server", tone: "teal" },
    { id: "slot", label: "Lookahead slot", icon: "cache", tone: "orange" },
    { id: "source", label: "Source rows", icon: "database", tone: "violet" },
  ],
  messages: [
    { from: "loop", to: "cursor", label: "next(): peek()" },
    { from: "source", to: "slot", label: "tr-000 into the slot", kind: "return" },
    { from: "cursor", to: "source", label: "fetch_one(): pull" },
    { from: "source", to: "cursor", label: "tr-001", kind: "return" },
    { from: "cursor", to: "slot", label: "empty the slot" },
    { from: "cursor", to: "loop", label: "yields tr-001", kind: "return" },
    { from: "loop", to: "cursor", label: "next(): peek()", step: 2 },
    { from: "source", to: "slot", label: "tr-002 into the slot", kind: "return", step: 2 },
    { from: "cursor", to: "source", label: "fetch_one(): pull", step: 2 },
    { from: "source", to: "cursor", label: "nothing left", kind: "return", step: 2 },
    { from: "cursor", to: "loop", label: "yields None", kind: "return", step: 2 },
    { from: "loop", to: "cursor", label: "peek()", step: 3 },
    { from: "source", to: "slot", label: "tr-000 into the slot", kind: "return", step: 3 },
    { from: "loop", to: "cursor", label: "fetch_one()", step: 3 },
    { from: "slot", to: "cursor", label: "tr-000 from the slot", kind: "return", step: 3 },
    { from: "cursor", to: "loop", label: "tr-000, then tr-001", kind: "return", step: 3 },
  ],
  notes: [
    { lane: "slot", text: "tr-000 lost", step: 1, at: 4.5 },
    { lane: "loop", text: "3 rows in: tr-001, None out", step: 2, at: 10.5 },
    { lane: "cursor", text: "every read takes the slot first", step: 3, at: 14.5 },
  ],
  steps: [
    { title: "Iteration 1: peek() fills the slot, fetch_one() pulls past it", covers: "tr-000 lost" },
    { title: "Iteration 2: the source runs dry and the loop gets None", covers: "the TypeError" },
    { title: "The fix: fetch_one() takes the peeked row first", covers: "solution/rowkit/cursor.py" },
  ],
};

export default spec;
