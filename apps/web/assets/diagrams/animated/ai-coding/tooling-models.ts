import type { DiagramSpec } from "@/components/diagrams/types";

// The two ways companies run an AI-assisted round. Left: the company's interview platform with a built-in chat
// (CoderPad, HackerRank, CodeSignal). Right: the candidate's own editor and AI tool over a screen share.
// Tones follow the agents legend: the task and the person orange, the model green, the code and tools teal,
// the watcher neutral.
const spec: DiagramSpec = {
  title: "Two tooling models for the AI-assisted round",
  width: 900,
  height: 380,
  steps: [
    { title: "Platform assistant: the company picks the tool", covers: "Company-picked models" },
    { title: "Your own IDE and AI", covers: "Your tools, screen shared" },
  ],
  zones: [
    { id: "platform", title: "Platform assistant", tone: "blue", x: 20, y: 40, w: 420, h: 320 },
    { id: "own", title: "Your own IDE and AI", tone: "teal", x: 460, y: 40, w: 420, h: 320 },
  ],
  nodes: [
    { id: "you1", label: "You", sub: "type prompts", icon: "user-check", tone: "orange", x: 120, y: 130, w: 160, h: 58, step: 1 },
    { id: "chat", label: "AI chat panel", sub: "the company picks models", icon: "chat", tone: "green", x: 330, y: 130, w: 210, h: 58, step: 1 },
    { id: "pad", label: "Shared pad", sub: "files, editor, tests", icon: "file", tone: "teal", x: 330, y: 280, w: 210, h: 58, step: 1 },
    { id: "watch1", label: "Interviewer", sub: "sees every prompt", icon: "eye", tone: "neutral", x: 120, y: 280, w: 160, h: 58, step: 1 },

    { id: "you2", label: "You", sub: "your own laptop", icon: "user-check", tone: "orange", x: 560, y: 130, w: 160, h: 58, step: 2 },
    { id: "agent", label: "Your AI tool", sub: "Cursor, Claude Code, Codex", icon: "robot", tone: "green", x: 770, y: 130, w: 216, h: 58, step: 2 },
    { id: "ide", label: "Your IDE", sub: "the repo on your disk", icon: "code2", tone: "teal", x: 770, y: 280, w: 216, h: 58, step: 2 },
    { id: "watch2", label: "Interviewer", sub: "watches your screen", icon: "eye", tone: "neutral", x: 560, y: 280, w: 170, h: 58, step: 2 },
  ],
  edges: [
    { from: "you1", to: "chat", label: "prompt", packet: true },
    { from: "chat", to: "pad", label: "you paste it in", dashed: true, packet: true, delay: 1 },
    { from: "pad", to: "watch1", label: "watched live", flow: true },

    { from: "you2", to: "agent", label: "prompt", packet: true },
    { from: "agent", to: "ide", label: "edits files", packet: true, delay: 1 },
    { from: "ide", to: "watch2", label: "screen share", flow: true },
  ],
};

export default spec;
