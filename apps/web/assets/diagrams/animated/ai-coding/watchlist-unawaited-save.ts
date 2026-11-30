import type { SequenceSpec } from "@/components/diagrams/types";

// B3, the save that is not awaited, traced through one add. Step 1 is the starter: add_item calls
// self.lists.save(lst) without await (handlers.py line 42), so Python builds a coroutine object that never runs;
// the 201 goes out with the title in its body, and the next GET reads an empty list (python3 -m marquee shows it).
// Step 2 is trap t1, the await added where the RuntimeWarning points: with the store busy once, ListRepo.save
// catches StoreBusy and calls the retry without await (storage.py line 85), so the 201 goes out and nothing is
// written. Step 3 is solution/: both awaits, so the answer leaves only after the store has the list.
// In Node.js a missing await lets the write run after the answer; in Python the coroutine never starts at all.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "B3: the answer leaves, the write never runs",
  width: 880,
  lanes: [
    { id: "test", label: "Test", icon: "test-tube", tone: "neutral" },
    { id: "handler", label: "Handlers", icon: "api", tone: "teal" },
    { id: "repo", label: "ListRepo", icon: "server", tone: "violet" },
    { id: "store", label: "MemoryStore", icon: "database", tone: "violet" },
  ],
  messages: [
    { from: "test", to: "handler", label: "POST /lists/l1/items, 3104" },
    { from: "handler", to: "repo", label: "await load(l1)" },
    { from: "repo", to: "handler", label: "items: []", kind: "return" },
    { from: "handler", to: "repo", label: "save(lst), no await", kind: "async" },
    { from: "handler", to: "test", label: "201, items: [3104]", kind: "return" },
    { from: "test", to: "handler", label: "GET /lists/l1" },
    { from: "handler", to: "test", label: "200, items: []", kind: "return" },
    { from: "handler", to: "repo", label: "await save(lst)", step: 2 },
    { from: "repo", to: "store", label: "save", step: 2 },
    { from: "store", to: "repo", label: "raise StoreBusy", kind: "return", step: 2 },
    { from: "repo", to: "store", label: "retry, no await", kind: "async", step: 2 },
    { from: "handler", to: "test", label: "201", kind: "return", step: 2 },
    { from: "repo", to: "store", label: "await the retry", step: 3 },
    { from: "store", to: "repo", label: "stored", kind: "return", step: 3 },
    { from: "handler", to: "test", label: "201, after the write", kind: "return", step: 3 },
  ],
  notes: [
    { lane: "repo", text: "a coroutine object that never runs", at: 3.5 },
    { lane: "test", text: "RuntimeWarning: never awaited", at: 6.5 },
    { lane: "store", text: "nothing written: the title is lost", step: 2, at: 11.5 },
    { lane: "store", text: "one write, before the answer", step: 3, at: 14.5 },
  ],
  steps: [
    { title: "The starter: the 201 leaves and the save never starts" },
    { title: "Await in the handler only: a busy store still loses the title" },
    { title: "The fix: await both saves, then answer" },
  ],
};

export default spec;
