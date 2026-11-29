import type { DiagramSpec } from "@/components/diagrams/types";

// Relay before and after the batching PR, then where the five blockers sit.
// Step 1: the base, one store call per event. Step 2: the PR's buffer and flush. Step 3: the PR's failure and
// shutdown paths (note that nothing reaches the dead-letter sink). Step 4: the five blockers, in red.
// Tones: callers neutral, the service and processors teal, buffer and retry queue orange, store and sink violet,
// the blockers red.
const spec: DiagramSpec = {
  title: "Relay before and after the batching PR",
  width: 1020,
  height: 520,
  steps: [
    { title: "Before: one event per store call", covers: "488 events/s" },
    { title: "The PR: buffer, then 25 events per call", covers: "7,692 events/s" },
    { title: "The PR's failure and shutdown paths" },
    { title: "Where the five blockers sit", covers: "F1 to F5" },
  ],
  zones: [
    { id: "callers", title: "Callers", tone: "neutral", x: 20, y: 30, w: 170, h: 460 },
    { id: "relay", title: "Relay instance", tone: "teal", x: 210, y: 30, w: 570, h: 460 },
    { id: "storage", title: "Storage", tone: "violet", x: 800, y: 30, w: 200, h: 460 },
  ],
  nodes: [
    { id: "req", label: "Requests", sub: "many threads", icon: "users", tone: "neutral", x: 105, y: 150, w: 150 },
    { id: "ticker", label: "Web layer", sub: "tick every 10 ms", icon: "timer", tone: "neutral", x: 105, y: 330, w: 150 },
    { id: "svc", label: "Service", sub: "handle, shutdown", icon: "server", tone: "teal", x: 310, y: 150, w: 160 },
    { id: "factory", label: "Factory", sub: "picks by mode", icon: "coordinator", tone: "teal", x: 310, y: 330, w: 160 },
    { id: "sync", label: "SyncProcessor", sub: "one event per call", icon: "workers", tone: "teal", x: 500, y: 90, w: 180 },
    { id: "buffer", label: "Buffer", sub: "submit() appends", icon: "queue", tone: "orange", x: 500, y: 210, w: 170, step: 2 },
    { id: "flush", label: "flush()", sub: "25 per store call", icon: "lock", tone: "teal", accent: true, x: 690, y: 210, w: 160, step: 2 },
    { id: "close", label: "close()", sub: "sets closed only", icon: "flag", tone: "teal", x: 500, y: 330, w: 170, step: 3 },
    { id: "retry", label: "Retry queue", sub: "re-sent every tick", icon: "history", tone: "orange", x: 690, y: 330, w: 160, step: 3 },
    { id: "store", label: "Event store", sub: "max 50 per call", icon: "database", tone: "violet", x: 900, y: 170, w: 180 },
    { id: "dlq", label: "Dead letters", sub: "PR sends none here", icon: "log", tone: "violet", x: 900, y: 330, w: 180, step: 3 },
    { id: "b1", label: "F1: returns None", tone: "red", x: 310, y: 440, w: 160, h: 40, step: 4 },
    { id: "b2", label: "F2: 7,692 < 9,000", tone: "red", x: 900, y: 85, w: 180, h: 40, step: 4 },
    { id: "b3", label: "F3: rejected lost", tone: "red", x: 690, y: 440, w: 160, h: 40, step: 4 },
    { id: "b4", label: "F4: buffer dropped", tone: "red", x: 500, y: 440, w: 170, h: 40, step: 4 },
    { id: "b5", label: "F5: copy, write, delete", tone: "red", x: 690, y: 90, w: 160, h: 40, step: 4 },
  ],
  edges: [
    { from: "req", to: "svc", label: "POST", packet: true },
    { from: "ticker", to: "svc", label: "tick()", dashed: true },
    { from: "factory", to: "sync", label: "mode=sync", dashed: true, until: 1 },
    { from: "svc", to: "sync", label: "submit", packet: true, delay: 0.6, until: 1 },
    { from: "sync", to: "store", label: "1 event", packet: true, delay: 1.2, until: 1 },
    { from: "factory", to: "buffer", label: "mode=batch", dashed: true, step: 2 },
    { from: "svc", to: "buffer", label: "submit", packet: true, delay: 0.6, step: 2 },
    { from: "buffer", to: "flush", label: "full", packet: true, delay: 1.2, step: 2 },
    { from: "flush", to: "store", label: "25 events", packet: true, delay: 1.8, step: 2 },
    { from: "svc", to: "close", label: "shutdown()", dashed: true, step: 3 },
    { from: "flush", to: "retry", label: "unavailable", tone: "orange", dashed: true, step: 3 },
    { from: "retry", to: "store", label: "every tick", tone: "orange", dashed: true, flow: true, step: 3 },
    { from: "b1", to: "factory", tone: "red", dashed: true, step: 4 },
    { from: "b2", to: "store", tone: "red", dashed: true, step: 4 },
    { from: "b3", to: "dlq", label: "never arrives", tone: "red", dashed: true, step: 4 },
    { from: "b4", to: "close", tone: "red", dashed: true, step: 4 },
    { from: "b5", to: "flush", tone: "red", dashed: true, step: 4 },
  ],
};

export default spec;
