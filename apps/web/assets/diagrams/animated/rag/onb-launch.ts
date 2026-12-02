import type { DiagramSpec } from "@/components/diagrams/types";
import { RAG_TONE, fmt } from "@/components/diagrams/presets/rag";
import { SCALE_CORPUS, SCALE_INDEX, SCALE_TRAFFIC, chunksFor } from "@/components/diagrams/presets/rag-scale";

// Launching Slack as a new source on the archive (page rag-scenario-new-data-source, "Architecture"). The Slack chunks
// live in their own collection, so every stage changes only who the search service sends to it, and the kill switch is
// one flag.
//
// Steps: 1 backfill into a hidden collection (the flag is off: no query reads it); 2 permissions check (channel
// memberships into the principal store; persona tests with canary channels); 3 the evaluation stratum (200 Slack cases
// plus the 1,200 existing cases with Slack on); 4 internal users; 5 an opt-in source filter for everyone; 6 general,
// with the kill switch.
// Local constants (ILLUSTRATIVE; candidates for the preset):
// - Indexed threads 3.6M (public channels 2.8M + private channels 0.8M of 4.0M) × chunksFor(600) = 2 → 7.2M chunks.
// - Slack collection in memory: 7.2M × (1,024 INT8 + 128 links + 200 metadata = 1,352 B) = 9.73 GB + postings
//   3.6M × 600 tokens × 4 B × 30% = 2.59 GB → 12.3 GB, one shard, 3 replicas = 3 nodes (see onb-capacity.ts).
// - INTERNAL_USERS 2,000 (the assistant team and volunteers); TEST_CASES 1,200 existing (rag-test-sets page: six strata
//   of 200) + NEW_STRATUM 200; FLAG_SECONDS 30 (how long a flag change takes to reach every search node).
// From the presets: SCALE_CORPUS.chunks 64M in the main index; SCALE_TRAFFIC.users 1M.
//
// Grid: four columns x 95 | 330 | 565 | 795, three rows y 70 | 200 | 330; cards 150 to 178 wide (wide enough for subs). Tones (four plus
// neutral): Slack and the connector blue (text), the two indexes violet (stores; the Slack collection is the accent),
// the principal store teal (filters), the evaluation set lime (scores); users, tests, flags and search neutral.
// Facts (cited on the page, not drawn): Slack Events API delivers message, member_joined_channel and member_left_channel
// events; bots receive membership events only for channels the app belongs to (docs.slack.dev, checked 2026-12-02).

const THREADS = 4_000_000 * 0.9; // public + private channels
const chunks = THREADS * chunksFor(SCALE_CORPUS.sources.find((s) => s.id === "chat")?.tokens ?? 600); // 7.2M
const slackGB =
  (chunks * (SCALE_INDEX.bytes.int8 + SCALE_INDEX.bytes.links + SCALE_INDEX.bytes.metadata)) / 1e9 +
  (THREADS * 600 * 4 * 0.3) / 1e9; // 12.3
const INTERNAL_USERS = 2_000;
const TEST_CASES = 1_200;
const NEW_STRATUM = 200;
const FLAG_SECONDS = 30;

const X = [95, 330, 565, 795] as const;
const ROW = { top: 70, mid: 200, bottom: 330 } as const;
const m = (v: number) => `${(v / 1e6).toFixed(1)}M`;

const spec: DiagramSpec = {
  title: "Launching Slack as a source in six stages",
  width: 880,
  height: 400,
  steps: [
    { title: `Backfill ${m(chunks)} chunks into a hidden collection; the Slack flag is off` },
    { title: "Permissions check: channel members into the principal store, canary channels probed" },
    { title: `Evaluation: ${NEW_STRATUM} Slack cases plus the ${fmt(TEST_CASES)} existing ones, Slack on` },
    { title: `Internal: ${fmt(INTERNAL_USERS)} staff search the Slack collection` },
    { title: "Source filter: anyone may switch Slack on for their own questions" },
    { title: `General: Slack on for all ${fmt(SCALE_TRAFFIC.users)}; the kill switch acts in ${FLAG_SECONDS} s` },
  ],
  zones: [],
  nodes: [
    {
      id: "slack",
      label: "Slack",
      sub: "Web + Events APIs",
      icon: "chat",
      tone: RAG_TONE.text,
      fill: "soft",
      x: X[0],
      y: ROW.top,
      w: 160,
    },
    {
      id: "connector",
      label: "Connector",
      sub: "threads → chunks",
      icon: "pipeline",
      tone: RAG_TONE.text,
      fill: "pastel",
      x: X[1],
      y: ROW.top,
      w: 162,
    },
    {
      id: "slackIdx",
      label: "Slack collection",
      sub: `${m(chunks)} chunks, ${slackGB.toFixed(1)} GB`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      accent: true,
      x: X[2],
      y: ROW.top,
      w: 178,
    },
    {
      id: "flags",
      label: "Source flags",
      sub: "per source",
      icon: "flag",
      tone: RAG_TONE.infra,
      x: X[3],
      y: ROW.top,
      w: 150,
    },
    {
      id: "tests",
      label: "Persona tests",
      sub: "canary channels",
      icon: "shield",
      tone: RAG_TONE.infra,
      step: 2,
      x: X[0],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "principals",
      label: "Principals",
      sub: "channel members",
      icon: "users",
      tone: RAG_TONE.keyword,
      fill: "pastel",
      step: 2,
      x: X[1],
      y: ROW.mid,
      w: 158,
    },
    {
      id: "search",
      label: "Search service",
      sub: "filters, fusion",
      icon: "search",
      tone: RAG_TONE.infra,
      x: X[2],
      y: ROW.mid,
      w: 160,
    },
    {
      id: "main",
      label: "Main index",
      sub: `${SCALE_CORPUS.chunks / 1e6}M chunks`,
      icon: "vector-index",
      tone: RAG_TONE.store,
      fill: "pastel",
      x: X[3],
      y: ROW.mid,
      w: 150,
    },
    {
      id: "evalset",
      label: "Eval set",
      sub: `${fmt(TEST_CASES)} + ${NEW_STRATUM} cases`,
      icon: "chart",
      tone: RAG_TONE.rank,
      fill: "pastel",
      step: 3,
      x: X[0],
      y: ROW.bottom,
      w: 162,
    },
    {
      id: "internal",
      label: "Internal users",
      sub: fmt(INTERNAL_USERS),
      icon: "users",
      tone: RAG_TONE.infra,
      step: 4,
      x: X[1],
      y: ROW.bottom,
      w: 150,
    },
    {
      id: "optin",
      label: "Opt-in users",
      sub: "Slack switched on",
      icon: "users",
      tone: RAG_TONE.infra,
      step: 5,
      x: X[2],
      y: ROW.bottom,
      w: 160,
    },
    {
      id: "everyone",
      label: "All users",
      sub: `${SCALE_TRAFFIC.users / 1e6}M`,
      icon: "users",
      tone: RAG_TONE.infra,
      x: X[3],
      y: ROW.bottom,
      w: 150,
    },
  ],
  edges: [
    // Step 1: the backfill fills a collection nobody reads yet; everyone still searches the main index.
    { from: "slack", to: "connector", label: "threads", packet: true },
    { from: "connector", to: "slackIdx", label: "upsert", packet: true, delay: 0.6 },
    { from: "everyone", to: "search", packet: true },
    { from: "search", to: "main", label: "every query", packet: true, delay: 0.6 },
    { from: "flags", to: "search", label: "Slack: off", dashed: true, until: 3, labelAt: 0.45 },

    // Step 2: memberships and persona probes.
    { from: "connector", to: "principals", packet: true },
    { from: "principals", to: "search", label: "principals" },
    { from: "tests", to: "slackIdx", label: "canary probes", dashed: true, labelAt: 0.4 },

    // Step 3: the evaluation set runs with Slack on.
    { from: "evalset", to: "search", label: "Slack on", dashed: true, packet: true, labelAt: 0.3 },
    { from: "search", to: "slackIdx", label: "eval only", dashed: true, step: 3, until: 3 },

    // Steps 4 to 6: who the search service sends to the Slack collection.
    { from: "flags", to: "search", label: "internal list", dashed: true, step: 4, until: 4, labelAt: 0.45 },
    { from: "internal", to: "search", packet: true },
    { from: "search", to: "slackIdx", label: "internal", packet: true, step: 4, until: 4 },
    { from: "flags", to: "search", label: "opt-in", dashed: true, step: 5, until: 5, labelAt: 0.45 },
    { from: "optin", to: "search", packet: true },
    { from: "search", to: "slackIdx", label: "+ opt-in", packet: true, step: 5, until: 5 },
    { from: "flags", to: "search", label: `kill switch, ${FLAG_SECONDS} s`, dashed: true, step: 6, labelAt: 0.45 },
    { from: "search", to: "slackIdx", label: "all users", packet: true, step: 6 },
  ],
};

export default spec;
