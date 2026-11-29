import type { SequenceSpec } from "@/components/diagrams/types";

// Blocker F5, the check-then-act race in the PR's flush(), with batch_size 10 as in the grader check
// (checks.test_blockers.TestConcurrentFlush). Thread A copies the front batch and writes it outside the lock.
// Thread B fills the buffer during that write, copies the same front batch and writes it again. Each thread then
// deletes "the first 10", so e0..e9 is stored twice and e100..e109 is deleted unwritten.
// Step 4 is the fix in solution/: take and remove under the lock, one writer at a time.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "Two overlapping flushes in the PR",
  width: 880,
  lanes: [
    { id: "a", label: "Thread A", icon: "workers", tone: "teal" },
    { id: "buf", label: "Buffer", icon: "queue", tone: "orange" },
    { id: "b", label: "Thread B", icon: "workers", tone: "blue" },
    { id: "store", label: "Event store", icon: "database", tone: "violet" },
  ],
  messages: [
    { from: "a", to: "buf", label: "append e0..e9: full" },
    { from: "buf", to: "a", label: "copy front 10", kind: "return" },
    { from: "a", to: "store", label: "write e0..e9 (no lock held)" },
    { from: "b", to: "buf", label: "append e100..e109", step: 2 },
    { from: "buf", to: "b", label: "copy front 10: e0..e9", kind: "return", step: 2 },
    { from: "b", to: "store", label: "write e0..e9 again", step: 2 },
    { from: "store", to: "b", label: "ok", kind: "return", step: 3 },
    { from: "b", to: "buf", label: "delete first 10", step: 3 },
    { from: "store", to: "a", label: "ok", kind: "return", step: 3 },
    { from: "a", to: "buf", label: "delete first 10", step: 3 },
    { from: "a", to: "buf", label: "take and remove, locked", step: 4 },
    { from: "b", to: "buf", label: "append; writer busy", step: 4 },
    { from: "a", to: "store", label: "write e0..e9, then e100..e109", step: 4 },
  ],
  notes: [
    { lane: "buf", text: "lock released here", step: 1, at: 2.5 },
    { lane: "store", text: "e0..e9 stored twice", step: 3, at: 9.5 },
    { lane: "buf", text: "e100..e109 gone, never written", step: 3, at: 9.6 },
    { lane: "store", text: "each event leaves once", step: 4, at: 12.5 },
  ],
  steps: [
    { title: "Thread A copies a batch and writes it outside the lock" },
    { title: "Thread B arrives during the write and copies the same batch" },
    { title: "Both delete the first 10: duplicates and a loss", covers: "Guarantees 1 and 2" },
    { title: "The fix: remove under the lock, one writer at a time" },
  ],
};

export default spec;
