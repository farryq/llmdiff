export interface OutputRecord {
  id: string;
  output: string;
}

export interface ItemDiff {
  id: string;
  exactMatch: boolean;
  normalizedMatch: boolean;
  similarityPct: number;
  beforeLen: number;
  afterLen: number;
  lengthDeltaPct: number;
  beforeJsonValid: boolean;
  afterJsonValid: boolean;
  jsonRegressed: boolean;
}

export interface LlmDiffReport {
  pairedCount: number;
  onlyInBefore: string[];
  onlyInAfter: string[];
  exactMatchPct: number;
  normalizedMatchPct: number;
  avgSimilarityPct: number;
  avgLengthDeltaPct: number;
  jsonRegressions: string[];
  worstItems: ItemDiff[];
  items: ItemDiff[];
  violations: string[];
}

export interface DiffOptions {
  keyField?: string;
  outputField?: string;
  minSimilarity?: number;
  failOnJsonRegression?: boolean;
  top?: number;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return new Set(words);
}

export function jaccardSimilarity(a: string, b: string): number {
  const sa = tokenize(a);
  const sb = tokenize(b);
  if (sa.size === 0 && sb.size === 0) return 100;
  let intersection = 0;
  for (const tok of sa) {
    if (sb.has(tok)) intersection++;
  }
  const union = sa.size + sb.size - intersection;
  return union === 0 ? 100 : (intersection / union) * 100;
}

function looksLikeJson(s: string): boolean {
  const t = s.trim();
  return t.startsWith("{") || t.startsWith("[");
}

function isValidJson(s: string): boolean {
  if (!looksLikeJson(s)) return false;
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

export function parseOutputsJsonl(
  content: string,
  keyField = "id",
  outputField = "output",
): OutputRecord[] {
  const rows: OutputRecord[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw new Error(`Invalid JSON on line ${i + 1}`);
    }

    const id = String(obj[keyField] ?? obj.id ?? obj.case_id ?? i + 1).trim();
    const rawOut = obj[outputField] ?? obj.output ?? obj.response ?? obj.completion ?? obj.text ?? "";
    const output = typeof rawOut === "string" ? rawOut : JSON.stringify(rawOut);
    rows.push({ id, output });
  }

  return rows;
}

export function diffOutputs(
  beforeRows: OutputRecord[],
  afterRows: OutputRecord[],
  options: DiffOptions = {},
): LlmDiffReport {
  const beforeMap = new Map(beforeRows.map((r) => [r.id, r.output]));
  const afterMap = new Map(afterRows.map((r) => [r.id, r.output]));

  const onlyInBefore = Array.from(beforeMap.keys()).filter((id) => !afterMap.has(id)).sort();
  const onlyInAfter = Array.from(afterMap.keys()).filter((id) => !beforeMap.has(id)).sort();

  const items: ItemDiff[] = [];
  const jsonRegressions: string[] = [];

  for (const [id, bOut] of beforeMap.entries()) {
    const aOut = afterMap.get(id);
    if (aOut === undefined) continue;

    const exactMatch = bOut === aOut;
    const normalizedMatch = normalize(bOut) === normalize(aOut);
    const similarityPct = Math.round(jaccardSimilarity(bOut, aOut) * 10) / 10;
    const beforeLen = bOut.length;
    const afterLen = aOut.length;
    const lengthDeltaPct = beforeLen > 0 ? Math.round(((afterLen - beforeLen) / beforeLen) * 1000) / 10 : 0;
    const beforeJsonValid = isValidJson(bOut);
    const afterJsonValid = isValidJson(aOut);
    const jsonRegressed = beforeJsonValid && !afterJsonValid;
    if (jsonRegressed) jsonRegressions.push(id);

    items.push({
      id,
      exactMatch,
      normalizedMatch,
      similarityPct,
      beforeLen,
      afterLen,
      lengthDeltaPct,
      beforeJsonValid,
      afterJsonValid,
      jsonRegressed,
    });
  }

  const pairedCount = items.length;
  const exactMatchPct =
    pairedCount > 0 ? Math.round((items.filter((i) => i.exactMatch).length / pairedCount) * 1000) / 10 : 0;
  const normalizedMatchPct =
    pairedCount > 0 ? Math.round((items.filter((i) => i.normalizedMatch).length / pairedCount) * 1000) / 10 : 0;
  const avgSimilarityPct =
    pairedCount > 0 ? Math.round((items.reduce((s, i) => s + i.similarityPct, 0) / pairedCount) * 10) / 10 : 0;
  const avgLengthDeltaPct =
    pairedCount > 0 ? Math.round((items.reduce((s, i) => s + i.lengthDeltaPct, 0) / pairedCount) * 10) / 10 : 0;

  const top = options.top ?? 5;
  const worstItems = [...items]
    .filter((i) => !i.exactMatch)
    .sort((a, b) => Number(b.jsonRegressed) - Number(a.jsonRegressed) || a.similarityPct - b.similarityPct)
    .slice(0, top);

  const violations: string[] = [];
  if (options.minSimilarity !== undefined && avgSimilarityPct < options.minSimilarity) {
    violations.push(
      `Average similarity ${avgSimilarityPct.toFixed(1)}% is below --min-similarity ${options.minSimilarity}%`,
    );
  }
  if (options.failOnJsonRegression && jsonRegressions.length > 0) {
    violations.push(`JSON validity regressed on ${jsonRegressions.length} item(s): ${jsonRegressions.join(", ")}`);
  }

  return {
    pairedCount,
    onlyInBefore,
    onlyInAfter,
    exactMatchPct,
    normalizedMatchPct,
    avgSimilarityPct,
    avgLengthDeltaPct,
    jsonRegressions,
    worstItems,
    items,
    violations,
  };
}

export function formatDiffText(report: LlmDiffReport): string {
  const lines: string[] = [];
  lines.push("llmdiff — LLM Output Diff Summary");
  lines.push("=================================");
  lines.push(`Paired:           ${report.pairedCount} (before-only=${report.onlyInBefore.length}, after-only=${report.onlyInAfter.length})`);
  lines.push(`Exact Match:      ${report.exactMatchPct.toFixed(1)}% (normalized: ${report.normalizedMatchPct.toFixed(1)}%)`);
  lines.push(`Avg Similarity:   ${report.avgSimilarityPct.toFixed(1)}% (Jaccard)`);
  lines.push(`Avg Length Delta: ${report.avgLengthDeltaPct >= 0 ? "+" : ""}${report.avgLengthDeltaPct.toFixed(1)}%`);
  lines.push(`JSON Regressions: ${report.jsonRegressions.length}`);

  if (report.worstItems.length > 0) {
    lines.push("");
    lines.push("Largest Drifts:");
    for (const item of report.worstItems) {
      const flag = item.jsonRegressed ? " [JSON-BROKEN]" : "";
      lines.push(
        `  - ${item.id}: sim=${item.similarityPct.toFixed(1)}% | len=${item.beforeLen}->${item.afterLen}${flag}`,
      );
    }
  }

  if (report.violations.length > 0) {
    lines.push("");
    lines.push("FAILURES:");
    for (const v of report.violations) {
      lines.push(`  ✗ ${v}`);
    }
  } else {
    lines.push("");
    lines.push("Status: PASS");
  }

  return lines.join("\n");
}

export function formatDiffMarkdown(report: LlmDiffReport): string {
  const status = report.violations.length === 0 ? "PASS" : "FAIL";
  const lines: string[] = [];
  lines.push(`### llmdiff Report — **${status}**`);
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Paired Outputs | ${report.pairedCount} |`);
  lines.push(`| Exact / Normalized Match | ${report.exactMatchPct.toFixed(1)}% / ${report.normalizedMatchPct.toFixed(1)}% |`);
  lines.push(`| Avg Jaccard Similarity | **${report.avgSimilarityPct.toFixed(1)}%** |`);
  lines.push(`| Avg Length Delta | ${report.avgLengthDeltaPct >= 0 ? "+" : ""}${report.avgLengthDeltaPct.toFixed(1)}% |`);
  lines.push(`| JSON Regressions | ${report.jsonRegressions.length} |`);

  if (report.worstItems.length > 0) {
    lines.push("");
    lines.push("| ID | Similarity | Length | JSON |");
    lines.push("| --- | --- | --- | --- |");
    for (const i of report.worstItems) {
      lines.push(`| \`${i.id}\` | ${i.similarityPct.toFixed(1)}% | ${i.beforeLen} -> ${i.afterLen} | ${i.jsonRegressed ? "BROKEN" : "ok"} |`);
    }
  }

  return lines.join("\n");
}

export const DEMO_BEFORE_JSONL = [
  { id: "q1", output: "Paris is the capital of France." },
  { id: "q2", output: '{"status":"ok","items":[1,2,3]}' },
  { id: "q3", output: "Use parameterized queries to prevent SQL injection." },
  { id: "q4", output: "HTTP 429 means Too Many Requests." },
]
  .map((r) => JSON.stringify(r))
  .join("\n");

export const DEMO_AFTER_JSONL = [
  { id: "q1", output: "Paris is the capital of France." },
  { id: "q2", output: '{"status":"ok","items":[1,2,3' },
  { id: "q3", output: "Always use prepared statements or parameterized queries to stop SQL injection attacks." },
  { id: "q4", output: "http 429 means too many requests." },
]
  .map((r) => JSON.stringify(r))
  .join("\n");
