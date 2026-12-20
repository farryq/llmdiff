import { describe, expect, it } from "vitest";
import {
  DEMO_AFTER_JSONL,
  DEMO_BEFORE_JSONL,
  diffOutputs,
  formatDiffMarkdown,
  formatDiffText,
  parseOutputsJsonl,
} from "../src/index.js";

describe("llmdiff", () => {
  it("detects exact, normalized, similarity, and JSON regressions on demo data", () => {
    const report = diffOutputs(
      parseOutputsJsonl(DEMO_BEFORE_JSONL),
      parseOutputsJsonl(DEMO_AFTER_JSONL),
      { failOnJsonRegression: true, minSimilarity: 90 },
    );
    expect(report.pairedCount).toBe(4);
    expect(report.exactMatchPct).toBe(25);
    expect(report.normalizedMatchPct).toBe(50);
    expect(report.jsonRegressions).toEqual(["q2"]);
    expect(report.violations.length).toBeGreaterThanOrEqual(1);
    expect(formatDiffText(report)).toContain("[JSON-BROKEN]");
    expect(formatDiffMarkdown(report)).toContain("### llmdiff Report");
  });

  it("passes cleanly for identical outputs", () => {
    const rows = parseOutputsJsonl(DEMO_BEFORE_JSONL);
    const report = diffOutputs(rows, rows, { failOnJsonRegression: true, minSimilarity: 99 });
    expect(report.exactMatchPct).toBe(100);
    expect(report.avgSimilarityPct).toBe(100);
    expect(report.violations).toHaveLength(0);
  });
});
