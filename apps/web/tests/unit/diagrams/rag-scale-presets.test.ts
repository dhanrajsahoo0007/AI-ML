import { describe, expect, it } from "vitest";
import { CORPUS, PROMPT } from "@/components/diagrams/presets/rag";
import {
  LADDER,
  SCALE_ALL_OCR,
  SCALE_CORPUS,
  SCALE_COST,
  SCALE_ENRICH,
  SCALE_FUNNEL,
  SCALE_INDEX,
  SCALE_INGEST,
  SCALE_LATENCY,
  SCALE_QUESTIONS,
  SCALE_TRAFFIC,
  chunksFor,
} from "@/components/diagrams/presets/rag-scale";

describe("RAG scale preset: the 10-million-document archive", () => {
  it("chunks with the same chunker as the help-centre example", () => {
    expect(chunksFor(CORPUS.articleTokens)).toBe(CORPUS.chunksPerArticle);
    expect(SCALE_CORPUS.sources.map((s) => s.chunksPerDoc)).toEqual([17, 5, 6, 2, 3]);
    expect(chunksFor(10)).toBe(1);
  });

  it("adds up the corpus", () => {
    expect(SCALE_CORPUS.docs).toBe(10_000_000);
    expect(SCALE_CORPUS.chunks).toBe(64_000_000);
    expect(SCALE_CORPUS.chunksPerDoc).toBeCloseTo(6.4, 10);
    expect(SCALE_CORPUS.textTokens).toBe(21_300_000_000);
    expect(SCALE_CORPUS.pages).toBe(42_600_000);
    expect(SCALE_CORPUS.scannedPages).toBe(7_200_000);
    expect(SCALE_CORPUS.textPages).toBe(35_400_000);
    expect(SCALE_CORPUS.embedTokens).toBe(25_600_000_000);
    expect(Math.round(SCALE_CORPUS.growthVsHelpCentre)).toBe(17_778);
  });

  it("sizes the index", () => {
    expect(SCALE_INDEX.bytes).toMatchObject({ float32: 4_096, int8: 1_024, binary: 128, pq: 64 });
    expect(SCALE_INDEX.float32GB).toBeCloseTo(262.144, 3);
    expect(SCALE_INDEX.int8GB).toBeCloseTo(65.536, 3);
    expect(SCALE_INDEX.binaryGB).toBeCloseTo(8.192, 3);
    expect(SCALE_INDEX.pqGB).toBeCloseTo(4.096, 3);
    expect(SCALE_INDEX.linksGB).toBeCloseTo(8.192, 3);
    expect(SCALE_INDEX.metadataGB).toBeCloseTo(12.8, 3);
    expect(SCALE_INDEX.postingsGB).toBeCloseTo(25.56, 3);
    expect(SCALE_INDEX.memoryGB).toBeCloseTo(112.088, 3);
    expect(SCALE_INDEX.shards).toBe(4);
    expect(SCALE_INDEX.perShardGB).toBeCloseTo(28.022, 3);
    expect(SCALE_INDEX.perShardGB).toBeLessThan(SCALE_INDEX.nodeGB / 2);
    expect(SCALE_INDEX.nodes).toBe(12);
    expect(SCALE_INDEX.exactScanSeconds).toBeCloseTo(26.2, 1);
  });

  it("climbs the ladder from the help centre to a billion documents", () => {
    expect(LADDER.map((r) => r.docs)).toEqual([1_200, 100_000, 10_000_000, 1_000_000_000]);
    expect(LADDER.map((r) => Math.round(r.chunks))).toEqual([3_600, 640_000, 64_000_000, 6_400_000_000]);
    expect(LADDER[0].float32GB * 1_000).toBeCloseTo(CORPUS.indexMB, 0);
    expect(LADDER[1].float32GB).toBeCloseTo(2.62, 2);
    expect(LADDER[2].float32GB).toBeCloseTo(SCALE_INDEX.float32GB, 6);
    expect(LADDER[3].float32GB).toBeCloseTo(26_214.4, 1);
    expect(LADDER[3].exactScanSeconds / 60).toBeCloseTo(43.7, 1);
  });

  it("costs the backfill", () => {
    expect(SCALE_INGEST.textCoreHours).toBeCloseTo(491.67, 2);
    expect(SCALE_INGEST.textHours).toBeCloseTo(7.68, 2);
    expect(SCALE_INGEST.ocrGpuHours).toBeCloseTo(666.67, 2);
    expect(SCALE_INGEST.ocrHours).toBeCloseTo(83.33, 2);
    expect(SCALE_INGEST.ocrDays).toBeCloseTo(3.47, 2);
    expect(SCALE_INGEST.scannedPageShare).toBeCloseTo(0.169, 3);
    expect(SCALE_INGEST.ocrTimeShare).toBeCloseTo(0.916, 3);
    expect(SCALE_INGEST.embedGpuHours).toBeCloseTo(142.22, 2);
    expect(SCALE_INGEST.embedHours).toBeCloseTo(17.78, 2);
    expect(SCALE_INGEST.embedUsd).toBeCloseTo(355.56, 2);
    expect(SCALE_INGEST.ocrUsd).toBeCloseTo(1_666.67, 2);
  });

  it("costs enrichment", () => {
    expect(SCALE_ENRICH.inputTokens).toBe(32_000_000_000);
    expect(SCALE_ENRICH.outTokens).toBe(3_840_000_000);
    expect(SCALE_ENRICH.listUsd).toBeCloseTo(5_120, 6);
    expect(SCALE_ENRICH.batchUsd).toBeCloseTo(2_560, 6);
    expect(SCALE_ENRICH.perDocListUsd).toBeCloseTo(2_530, 6);
  });

  it("narrows 64M chunks to 5", () => {
    expect(SCALE_FUNNEL).toMatchObject({ chunks: 64_000_000, afterFilter: 1_280_000, candidates: 100, keep: 5 });
  });

  it("turns 1 million users into load", () => {
    expect(SCALE_TRAFFIC.dailyActive).toBe(200_000);
    expect(SCALE_TRAFFIC.perDay).toBe(1_000_000);
    expect(SCALE_TRAFFIC.avgPerSecond).toBeCloseTo(11.574, 3);
    expect(SCALE_TRAFFIC.peakPerSecond).toBeCloseTo(57.87, 2);
    expect(SCALE_TRAFFIC.retrievalPeakPerSecond).toBeCloseTo(40.51, 2);
    expect(Math.round(SCALE_TRAFFIC.promptTokensPeakPerSecond)).toBe(Math.round(40.509259 * PROMPT.total));
  });

  it("prices the plan without a parser router", () => {
    expect(SCALE_ALL_OCR.gpuHours).toBeCloseTo(3_944.44, 2);
    expect(SCALE_ALL_OCR.hours).toBeCloseTo(493.06, 2);
    expect(SCALE_ALL_OCR.days).toBeCloseTo(20.54, 2);
    expect(SCALE_ALL_OCR.usd).toBeCloseTo(9_861.11, 2);
    expect(SCALE_ALL_OCR.timesRouted).toBeCloseTo(5.92, 2);
  });

  it("sizes hypothetical questions stored as vectors", () => {
    expect(SCALE_QUESTIONS.extraVectors).toBe(192_000_000);
    expect(SCALE_QUESTIONS.vectors).toBe(256_000_000);
    expect(SCALE_QUESTIONS.bytesPerExtraVector).toBe(1_352);
    expect(SCALE_QUESTIONS.extraGB).toBeCloseTo(259.584, 3);
    expect(SCALE_QUESTIONS.replicaGB).toBeCloseTo(371.672, 3);
    expect(SCALE_QUESTIONS.shards).toBe(12);
    expect(SCALE_QUESTIONS.keywordTextGB).toBeCloseTo(4.608, 3);
  });

  it("budgets the latency of one searched question", () => {
    expect(SCALE_LATENCY.ttftP50).toBe(592);
    expect(SCALE_LATENCY.ttftP95Sum).toBe(1_260);
    expect(SCALE_LATENCY.ttftP95).toBeCloseTo(1_101.3, 1);
    expect(SCALE_LATENCY.llmShareOfTtft).toBeCloseTo(0.676, 3);
    expect(SCALE_LATENCY.beforeModelP50).toBe(192);
    expect(SCALE_LATENCY.fullAnswerP50).toBe(1_692);
    expect(SCALE_LATENCY.concurrentAnswersAtPeak).toBeCloseTo(86.8, 1);
  });

  it("costs one question and one day", () => {
    expect(SCALE_COST.searchedPerDay).toBeCloseTo(700_000, 6);
    expect(SCALE_COST.skippedPerDay).toBeCloseTo(300_000, 6);
    expect(SCALE_COST.parts.answer).toBeCloseTo(0.00743, 5);
    expect(SCALE_COST.parts.check).toBeCloseTo(0.0002765, 7);
    expect(SCALE_COST.rerankPairsPerSecond).toBeCloseTo(4_050.9, 1);
    expect(SCALE_COST.rerankGpus).toBe(3);
    expect(SCALE_COST.rerankPerDay).toBeCloseTo(180, 6);
    expect(SCALE_COST.indexPerDay).toBeCloseTo(345.6, 6);
    expect(SCALE_COST.parts.rerank).toBeCloseTo(0.000257, 6);
    expect(SCALE_COST.parts.index).toBeCloseTo(0.000494, 6);
    expect(SCALE_COST.searched).toBeCloseTo(0.008457, 6);
    expect(SCALE_COST.answerShare).toBeCloseTo(0.8785, 3);
    expect(SCALE_COST.skipped).toBeCloseTo(0.00143, 6);
    expect(SCALE_COST.perDay).toBeCloseTo(6_349.2, 0);
    expect(SCALE_COST.perMessage).toBeCloseTo(0.00635, 5);
    expect(SCALE_COST.judgedPerDay).toBeCloseTo(10_000, 6);
    expect(SCALE_COST.judgePerDay).toBeCloseTo(65.3, 1);
  });
});
