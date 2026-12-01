// The scale running example for the RAG pages (plan: SYSTEM-DESIGN/plans/rag-at-scale-plan.md). The RAG track teaches
// every mechanism on Brightpost's help centre (presets/rag.ts: 1,200 articles, 3,600 chunks, 22 MB of vectors). The
// scale pages ask what happens when the same pipeline meets Brightpost's whole document archive: 10 million documents
// in five messy formats, read by 1 million users. Every number on those pages comes from the constants below, so a
// number that appears on two pages is the same number.
//
// Same chunker as presets/rag.ts (400-token chunks, 50-token overlap, stride 350). Bytes are decimal: 1 GB = 10^9 B.
// Every volume, mix, share and rate here is ILLUSTRATIVE unless a comment names a source. Model prices are imported
// from the enterprise case study's preset so the site quotes one price list.
//
// Not the same scenario as presets/gcase-enterprise.ts (Brightpost as an employer: 6.0M documents indexed, 4.0M Slack
// threads searched live). That case study is a full design with its own trade-offs; this file is a teaching ladder in
// which all 10 million documents are parsed, chunked and indexed.

import { PRICES } from "./gcase-enterprise";
import { ADVANCED, CORPUS, LATENCY_MS, PROMPT, TOP_K } from "./rag";

const GB = 1e9;
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);

/** Chunks for a document of this many tokens with the track's chunker: ceil((tokens − overlap) / stride), at least 1. */
export const chunksFor = (tokens: number) => Math.max(1, Math.ceil((tokens - CORPUS.overlapTokens) / CORPUS.stride));

// ── The corpus at 10 million documents ───────────────────────────────────────────────────────────

/** Tokens on one page of a typical business document (illustrative), used to turn tokens into pages for parsing. */
const TOKENS_PER_PAGE = 500;

/**
 * The archive, by source (illustrative mix). Working:
 * - Contracts and reports (PDF): 2.0M × 6,000 tokens → ceil(5,950 / 350) = 17 chunks each → 34M chunks.
 *   30% of them are scans with no text layer.
 * - Wiki pages and office documents: 3.0M × 1,500 → ceil(1,450 / 350) = 5 → 15M.
 * - Spreadsheets: 1.0M × 2,000 → ceil(1,950 / 350) = 6 → 6M.
 * - Chat exports: 3.0M × 600 → ceil(550 / 350) = 2 → 6M.
 * - Tickets and email: 1.0M × 1,000 → ceil(950 / 350) = 3 → 3M.
 * Total: 10.0M documents, 34 + 15 + 6 + 6 + 3 = 64M chunks (6.4 a document),
 * 12.0 + 4.5 + 2.0 + 1.8 + 1.0 = 21.3B tokens of text = 42.6M pages at 500 tokens a page.
 * Scanned pages: 2.0M × 30% × (6,000 / 500 = 12 pages) = 7.2M pages that need layout analysis and OCR.
 */
export const SCALE_CORPUS = (() => {
  const sources = [
    { id: "contracts", label: "Contracts and reports (PDF)", docs: 2_000_000, tokens: 6_000, scanned: 0.3 },
    { id: "office", label: "Wiki pages and office documents", docs: 3_000_000, tokens: 1_500, scanned: 0 },
    { id: "sheets", label: "Spreadsheets", docs: 1_000_000, tokens: 2_000, scanned: 0 },
    { id: "chat", label: "Chat exports", docs: 3_000_000, tokens: 600, scanned: 0 },
    { id: "tickets", label: "Tickets and email", docs: 1_000_000, tokens: 1_000, scanned: 0 },
  ].map((s) => ({ ...s, chunksPerDoc: chunksFor(s.tokens), chunks: s.docs * chunksFor(s.tokens) }));
  const docs = sum(sources.map((s) => s.docs)); // 10,000,000
  const chunks = sum(sources.map((s) => s.chunks)); // 64,000,000
  const textTokens = sum(sources.map((s) => s.docs * s.tokens)); // 21.3B
  const scannedPages = sum(sources.map((s) => (s.docs * s.scanned * s.tokens) / TOKENS_PER_PAGE)); // 7.2M
  return {
    name: "Brightpost document archive",
    sources,
    docs,
    chunks,
    chunksPerDoc: chunks / docs, // 6.4
    textTokens,
    tokensPerPage: TOKENS_PER_PAGE,
    pages: textTokens / TOKENS_PER_PAGE, // 42.6M
    scannedPages,
    textPages: textTokens / TOKENS_PER_PAGE - scannedPages, // 35.4M
    /** What the embedder reads: overlaps are read twice. 64M × 400 = 25.6B tokens. */
    embedTokens: chunks * CORPUS.chunkTokens,
    growthVsHelpCentre: chunks / CORPUS.chunks, // 17,778 times the help centre's 3,600 chunks
  } as const;
})();

// ── Vectors and index memory ─────────────────────────────────────────────────────────────────

/**
 * Index sizing at 64M chunks. 1,024-dimension embeddings (a common size for current models; the help centre example
 * uses 1,536). Working, per vector: float32 1,024 × 4 = 4,096 B; INT8 (scalar quantisation, 1 byte a dimension)
 * 1,024 B, 4 times smaller; binary (1 bit a dimension) 128 B, 32 times smaller; product quantisation with 64
 * sub-vectors of 16 dimensions and one-byte codes 64 B, 64 times smaller (the same ratio as rag.ts VECTOR_INDEX).
 * - float32: 64M × 4,096 = 262.1 GB. INT8: 65.5 GB. Binary: 8.2 GB. PQ: 4.1 GB.
 * - HNSW links: M = 16 gives up to 2M = 32 neighbours on the bottom layer × 4 B ids = 128 B → 8.2 GB.
 * - Metadata next to each vector: about 200 B (ids, source, date, access principals) → 12.8 GB.
 * - Keyword postings for hybrid search: about 30% of 21.3B tokens × 4 B = 25.6 GB.
 * In memory with INT8 vectors: 65.5 + 8.2 + 12.8 + 25.6 = 112.1 GB a replica; the float32 copy (262.1 GB) stays on SSD
 * for rescoring. At no more than 32 GB of index on a 64 GB node: ceil(112.1 / 32) = 4 shards of 28.0 GB;
 * 3 replicas of each (two can fail or be rebuilt) = 12 nodes.
 * Exact search for comparison: reading 262.1 GB at 10 GB/s of memory bandwidth takes 26 s a query.
 */
export const SCALE_INDEX = (() => {
  const dims = 1_024;
  const n = SCALE_CORPUS.chunks;
  const bytes = { float32: dims * 4, int8: dims, binary: dims / 8, pq: dims / 16, links: 128, metadata: 200 } as const;
  const float32GB = (n * bytes.float32) / GB;
  const int8GB = (n * bytes.int8) / GB;
  const binaryGB = (n * bytes.binary) / GB;
  const pqGB = (n * bytes.pq) / GB;
  const linksGB = (n * bytes.links) / GB;
  const metadataGB = (n * bytes.metadata) / GB;
  const postingsGB = (SCALE_CORPUS.textTokens * 4 * 0.3) / GB;
  const memoryGB = int8GB + linksGB + metadataGB + postingsGB;
  const shardBudgetGB = 32;
  const shards = Math.ceil(memoryGB / shardBudgetGB);
  const replicas = 3;
  const scanGBPerSecond = 10;
  return {
    dims,
    bytes,
    float32GB, // 262.1
    int8GB, // 65.5
    binaryGB, // 8.2
    pqGB, // 4.1
    linksGB, // 8.2
    metadataGB, // 12.8
    postingsGB, // 25.6
    memoryGB, // 112.1
    nodeGB: 64,
    shardBudgetGB,
    shards, // 4
    perShardGB: memoryGB / shards, // 28.0
    replicas,
    nodes: shards * replicas, // 12
    hnswM: 16,
    scanGBPerSecond,
    exactScanSeconds: float32GB / scanGBPerSecond, // 26.2
  } as const;
})();

/**
 * The ladder: the same pipeline at four corpus sizes. The first rung is the help centre exactly as presets/rag.ts has
 * it (1,536 dimensions, 3 chunks an article). The other rungs use the archive's shape: 6.4 chunks a document and
 * 1,024-dimension float32 vectors (4,096 B). Exact-scan time is the float32 size over 10 GB/s.
 *   1,200 docs → 3,600 chunks → 22 MB → 2 ms          100,000 docs → 640,000 chunks → 2.6 GB → 0.26 s
 *   10M docs → 64M chunks → 262.1 GB → 26 s           1B docs → 6.4B chunks → 26,214 GB (26.2 TB) → 44 minutes
 */
export const LADDER = (() => {
  const rung = (id: string, docs: number) => {
    const chunks = docs * SCALE_CORPUS.chunksPerDoc;
    const float32GB = (chunks * SCALE_INDEX.bytes.float32) / GB;
    return { id, docs, chunks, float32GB, exactScanSeconds: float32GB / SCALE_INDEX.scanGBPerSecond };
  };
  const helpCentreGB = CORPUS.indexBytes / GB;
  return [
    {
      id: "help-centre",
      docs: CORPUS.articles,
      chunks: CORPUS.chunks,
      float32GB: helpCentreGB, // 0.022
      exactScanSeconds: helpCentreGB / SCALE_INDEX.scanGBPerSecond, // 0.0022
    },
    rung("department", 100_000),
    rung("archive", SCALE_CORPUS.docs),
    rung("web-scale", 1_000_000_000),
  ] as const;
})();

// ── Ingestion: the one-off backfill ────────────────────────────────────────────────────────────

/**
 * Time and cost to ingest the archive once (rates illustrative; the parsing page checks them against published
 * benchmarks). Working:
 * - Parse, text layer present: 35.4M pages ÷ 20 pages a second a CPU core = 1.77M core-seconds = 492 core-hours;
 *   on 64 cores, 7.7 hours.
 * - Parse, scanned (layout model + OCR): 7.2M pages ÷ 3 pages a second a GPU = 2.4M GPU-seconds = 667 GPU-hours;
 *   on 8 GPUs, 83 hours (3.5 days). 17% of the pages take 92% of the parse wall-clock time.
 * - Embed: 25.6B tokens ÷ 50,000 tokens a second a GPU = 512,000 GPU-seconds = 142 GPU-hours; on 8 GPUs, 17.8 hours;
 *   at 2.50 USD a GPU-hour, 356 USD.
 * - OCR GPU cost: 667 × 2.50 = 1,667 USD.
 */
export const SCALE_INGEST = (() => {
  const textPagesPerCoreSecond = 20;
  const scannedPagesPerGpuSecond = 3;
  const embedTokensPerGpuSecond = 50_000;
  const cores = 64;
  const gpus = 8;
  const textCoreHours = SCALE_CORPUS.textPages / textPagesPerCoreSecond / 3_600;
  const ocrGpuHours = SCALE_CORPUS.scannedPages / scannedPagesPerGpuSecond / 3_600;
  const embedGpuHours = SCALE_CORPUS.embedTokens / embedTokensPerGpuSecond / 3_600;
  const textHours = textCoreHours / cores;
  const ocrHours = ocrGpuHours / gpus;
  return {
    textPagesPerCoreSecond,
    scannedPagesPerGpuSecond,
    embedTokensPerGpuSecond,
    cores,
    gpus,
    textCoreHours, // 491.7
    textHours, // 7.7
    ocrGpuHours, // 666.7
    ocrHours, // 83.3
    ocrDays: ocrHours / 24, // 3.5
    scannedPageShare: SCALE_CORPUS.scannedPages / SCALE_CORPUS.pages, // 0.169
    ocrTimeShare: ocrHours / (ocrHours + textHours), // 0.916
    embedGpuHours, // 142.2
    embedHours: embedGpuHours / gpus, // 17.8
    gpuHourUsd: PRICES.gpuHour,
    embedUsd: embedGpuHours * PRICES.gpuHour, // 355.6
    ocrUsd: ocrGpuHours * PRICES.gpuHour, // 1,666.7
  } as const;
})();

/**
 * LLM enrichment of every chunk (a summary line, keywords and hypothetical questions) with the small model.
 * Working: input 64M × (400 chunk + 100 instruction tokens) = 32.0B tokens × 0.10 USD a million = 3,200 USD;
 * output 64M × 60 tokens = 3.84B × 0.50 = 1,920 USD; 5,120 USD at list price, 2,560 USD through a batch interface at
 * half price. At one summary a DOCUMENT instead (10M calls of 2,130 + 100 input and 60 output tokens):
 * 22.3B × 0.10 + 0.6B × 0.50 = 2,530 USD list.
 */
export const SCALE_ENRICH = (() => {
  const instructionTokens = 100;
  const outputTokens = 60;
  const usd = (tokens: number, perMillion: number) => (tokens * perMillion) / 1e6;
  const inputTokens = SCALE_CORPUS.chunks * (CORPUS.chunkTokens + instructionTokens);
  const outTokens = SCALE_CORPUS.chunks * outputTokens;
  const listUsd = usd(inputTokens, PRICES.small.input) + usd(outTokens, PRICES.small.output);
  const docInputTokens = SCALE_CORPUS.textTokens + SCALE_CORPUS.docs * instructionTokens;
  const docOutTokens = SCALE_CORPUS.docs * outputTokens;
  return {
    instructionTokens,
    outputTokens,
    inputTokens, // 32.0B
    outTokens, // 3.84B
    listUsd, // 5,120
    batchDiscount: 0.5,
    batchUsd: listUsd * 0.5, // 2,560
    perDocListUsd: usd(docInputTokens, PRICES.small.input) + usd(docOutTokens, PRICES.small.output), // 2,530
  } as const;
})();

// ── Retrieval: the funnel at 64M chunks ──────────────────────────────────────────────────────────

/**
 * One question through the funnel. Working: 64M chunks → the hard filter (what this user may read, the right
 * department and date range) keeps 2% (illustrative) = 1.28M → hybrid search returns the best 100 → the reranker
 * reads those 100 and keeps 5. The reranker sees 100 ÷ 64M = 0.00016% of the corpus.
 */
export const SCALE_FUNNEL = (() => {
  const filterShare = 0.02;
  return {
    chunks: SCALE_CORPUS.chunks,
    filterShare,
    afterFilter: SCALE_CORPUS.chunks * filterShare, // 1,280,000
    candidates: ADVANCED.candidates, // 100
    keep: TOP_K, // 5
  } as const;
})();

// ── Traffic: 1 million users ───────────────────────────────────────────────────────────────

/**
 * From users to load (illustrative). Working: 1,000,000 users × 20% active on a day = 200,000; × 5 questions =
 * 1,000,000 questions a day = 11.6 a second on average; peak = 5 × average (the rule on the capacity page) = 57.9 a
 * second. A router that answers 30% of messages without retrieval (greetings, follow-ups, arithmetic) leaves
 * 40.5 retrievals a second at peak. Prompt tokens at peak: 40.5 × 2,215 (rag.ts PROMPT) = 89,728 a second.
 */
export const SCALE_TRAFFIC = (() => {
  const users = 1_000_000;
  const activeShare = 0.2;
  const questionsEach = 5;
  const peakFactor = 5;
  const skipRetrievalShare = 0.3;
  const perDay = users * activeShare * questionsEach;
  const avgPerSecond = perDay / 86_400;
  const peakPerSecond = avgPerSecond * peakFactor;
  const retrievalPeakPerSecond = peakPerSecond * (1 - skipRetrievalShare);
  return {
    users,
    activeShare,
    dailyActive: users * activeShare, // 200,000
    questionsEach,
    perDay, // 1,000,000
    avgPerSecond, // 11.57
    peakFactor,
    peakPerSecond, // 57.87
    skipRetrievalShare,
    retrievalPeakPerSecond, // 40.51
    promptTokensPeakPerSecond: retrievalPeakPerSecond * PROMPT.total, // 89,728
  } as const;
})();

// ── Derived cases used by more than one page ─────────────────────────────────────────────────────

/**
 * The plan without a router: every one of the 42.6M pages through layout analysis and OCR.
 * Working: 42.6M ÷ 3 pages a second a GPU = 14.2M GPU-seconds = 3,944 GPU-hours; on 8 GPUs 493 hours = 20.5 days;
 * at 2.50 USD a GPU-hour, 9,861 USD. Routed (SCALE_INGEST): 667 GPU-hours, 3.5 days, 1,667 USD.
 */
export const SCALE_ALL_OCR = (() => {
  const gpuHours = SCALE_CORPUS.pages / SCALE_INGEST.scannedPagesPerGpuSecond / 3_600; // 3,944.4
  const hours = gpuHours / SCALE_INGEST.gpus; // 493.1
  return {
    gpuHours,
    hours,
    days: hours / 24, // 20.5
    usd: gpuHours * SCALE_INGEST.gpuHourUsd, // 9,861
    timesRouted: gpuHours / SCALE_INGEST.ocrGpuHours, // 5.9
  } as const;
})();

/**
 * Hypothetical questions stored as extra vectors (illustrative: 3 a chunk). Working: 64M × 3 = 192M extra vectors,
 * 256M in all (4 times as many). Each extra vector keeps an INT8 vector, graph links and the chunk's filter fields in
 * memory: 1,024 + 128 + 200 = 1,352 B, so 192M × 1,352 B = 259.6 GB more a replica: 112.1 + 259.6 = 371.7 GB,
 * ceil(371.7 / 32) = 12 shards instead of 4. The same questions as keyword-index text instead: the enrichment output
 * (3.84B tokens) at the postings rate (4 B a token, 30%) is at most 4.6 GB.
 */
export const SCALE_QUESTIONS = (() => {
  const perChunk = 3;
  const extraVectors = SCALE_CORPUS.chunks * perChunk; // 192M
  const bytesPerExtraVector = SCALE_INDEX.bytes.int8 + SCALE_INDEX.bytes.links + SCALE_INDEX.bytes.metadata; // 1,352
  const extraGB = (extraVectors * bytesPerExtraVector) / GB; // 259.6
  const replicaGB = SCALE_INDEX.memoryGB + extraGB; // 371.7
  return {
    perChunk,
    extraVectors,
    vectors: SCALE_CORPUS.chunks + extraVectors, // 256M
    bytesPerExtraVector,
    extraGB,
    replicaGB,
    shards: Math.ceil(replicaGB / SCALE_INDEX.shardBudgetGB), // 12
    keywordTextGB: (SCALE_ENRICH.outTokens * 4 * 0.3) / GB, // 4.6
  } as const;
})();

// ── Operations: one searched question, in time and money ─────────────────────────────────────────

const rss = (xs: readonly number[]) => Math.sqrt(sum(xs.map((x) => x * x)));

/**
 * The latency budget of one searched question at the archive (illustrative; p50 and p95 in milliseconds). The help
 * centre's stage times are in rag.ts LATENCY_MS; here the search fans out to 4 shards and a filter runs first.
 *   router 5 / 10 · cache lookup 5 / 15 · embed the question 20 / 40 · filter + hybrid search 40 / 90 ·
 *   rerank 100 pairs 120 / 200 · build the prompt 2 / 5 · first token 400 / 900
 * To the first token, p50: 5 + 5 + 20 + 40 + 120 + 2 + 400 = 592 ms. Stage p95s do not add (the tails are rarely all
 * slow at once): the sum of p95s, 1,260 ms, is an upper bound; treating the tails as independent gives
 * 592 + sqrt(5² + 10² + 20² + 50² + 80² + 3² + 500²) = 592 + 509 = 1,101 ms. The LLM is 400 of the 592 ms (68%).
 * Full answer, p50: the stages before the model (192 ms) + the whole answer (rag.ts fullAnswer, 1,500 ms) = 1,692 ms.
 * Answers being written at peak: 57.9 a second × 1.5 s = 87 at once.
 */
export const SCALE_LATENCY = (() => {
  const stages = [
    { id: "router", label: "Router", p50: 5, p95: 10 },
    { id: "cache", label: "Cache lookup", p50: 5, p95: 15 },
    { id: "embed", label: "Embed the question", p50: LATENCY_MS.embedQuery, p95: 40 },
    { id: "search", label: "Filter + hybrid search", p50: 40, p95: 90 },
    { id: "rerank", label: "Rerank 100 pairs", p50: LATENCY_MS.rerank100, p95: 200 },
    { id: "prompt", label: "Build the prompt", p50: LATENCY_MS.buildPrompt, p95: 5 },
    { id: "firstToken", label: "First token", p50: LATENCY_MS.firstToken, p95: 900 },
  ] as const;
  const ttftP50 = sum(stages.map((s) => s.p50)); // 592
  const beforeModelP50 = ttftP50 - LATENCY_MS.firstToken; // 192
  return {
    stages,
    ttftP50,
    ttftP95Sum: sum(stages.map((s) => s.p95)), // 1,260 (upper bound)
    ttftP95: ttftP50 + rss(stages.map((s) => s.p95 - s.p50)), // 1,101
    llmShareOfTtft: LATENCY_MS.firstToken / ttftP50, // 0.676
    beforeModelP50,
    fullAnswerP50: beforeModelP50 + LATENCY_MS.fullAnswer, // 1,692
    concurrentAnswersAtPeak: SCALE_TRAFFIC.peakPerSecond * (LATENCY_MS.fullAnswer / 1_000), // 86.8
  } as const;
})();

/**
 * What one question costs (illustrative volumes; model, GPU and node prices from gcase-enterprise.ts PRICES).
 * A searched question (70% of messages), answered by the mid-size model:
 * - Answer: 2,215 prompt tokens × 2.00 + 300 answer tokens × 10.00 USD a million = 0.00443 + 0.00300 = 0.00743 USD.
 * - Answer check by the small model on every answer: (2,215 + 300) × 0.10 + 50 × 0.50 a million = 0.00028 USD.
 * - Reranker: 4,051 pairs a second at peak ÷ 1,800 pairs a second a GPU (ms-marco-MiniLM-L6-v2 model card, V100; no
 *   passage length given) = 2.25, so 3 GPUs × 2.50 × 24 = 180 USD a day ÷ 700,000 searched questions = 0.000257 USD.
 * - Index: 12 nodes × 1.20 USD an hour × 24 = 345.60 USD a day ÷ 700,000 = 0.000494 USD.
 * Total 0.00846 USD; the answer model is 88% of it.
 * A message that skips retrieval (30%): 215 prompt tokens × 2.00 + 100 answer tokens × 10.00 a million = 0.00143 USD.
 * A day: 700,000 × 0.00846 + 300,000 × 0.00143 = 5,920 + 429 = 6,349 USD; 0.00635 USD a message on average.
 * Judging a 1% sample (10,000 answers a day) with the mid-size model, 2,515 tokens in and 150 out: 65 USD a day.
 */
export const SCALE_COST = (() => {
  const usd = (tokens: number, perMillion: number) => (tokens * perMillion) / 1e6;
  const answerTokens = 300;
  const skippedPromptTokens = PROMPT.instructionTokens + PROMPT.questionTokens; // 215
  const skippedAnswerTokens = 100;
  const searchedPerDay = SCALE_TRAFFIC.perDay * (1 - SCALE_TRAFFIC.skipRetrievalShare); // 700,000
  const skippedPerDay = SCALE_TRAFFIC.perDay * SCALE_TRAFFIC.skipRetrievalShare; // 300,000
  const answer = usd(PROMPT.total, PRICES.mid.input) + usd(answerTokens, PRICES.mid.output); // 0.00743
  const check = usd(PROMPT.total + answerTokens, PRICES.small.input) + usd(50, PRICES.small.output); // 0.0002765
  const rerankPairsPerSecond = SCALE_TRAFFIC.retrievalPeakPerSecond * ADVANCED.candidates; // 4,051
  const rerankPairsPerGpuSecond = 1_800;
  const rerankGpus = Math.ceil(rerankPairsPerSecond / rerankPairsPerGpuSecond); // 3
  const rerankPerDay = rerankGpus * PRICES.gpuHour * 24; // 180
  const indexPerDay = SCALE_INDEX.nodes * PRICES.searchNodeHour * 24; // 345.6
  const rerank = rerankPerDay / searchedPerDay; // 0.000257
  const index = indexPerDay / searchedPerDay; // 0.000494
  const searched = answer + check + rerank + index; // 0.00846
  const skipped = usd(skippedPromptTokens, PRICES.mid.input) + usd(skippedAnswerTokens, PRICES.mid.output); // 0.00143
  const perDay = searchedPerDay * searched + skippedPerDay * skipped; // 6,349
  const judgeSampleShare = 0.01;
  const judgedPerDay = SCALE_TRAFFIC.perDay * judgeSampleShare; // 10,000
  return {
    answerTokens,
    searchedPerDay,
    skippedPerDay,
    parts: { answer, check, rerank, index },
    rerankPairsPerSecond,
    rerankPairsPerGpuSecond,
    rerankGpus,
    rerankPerDay,
    indexPerDay,
    searched,
    answerShare: answer / searched, // 0.878
    skipped,
    perDay,
    perMessage: perDay / SCALE_TRAFFIC.perDay, // 0.00635
    judgeSampleShare,
    judgedPerDay,
    judgePerDay: judgedPerDay * (usd(PROMPT.total + answerTokens, PRICES.mid.input) + usd(150, PRICES.mid.output)), // 65.3
  } as const;
})();
