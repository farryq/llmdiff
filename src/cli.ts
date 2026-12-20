import { readFileSync, writeFileSync } from "node:fs";
import {
  DEMO_AFTER_JSONL,
  DEMO_BEFORE_JSONL,
  diffOutputs,
  formatDiffMarkdown,
  formatDiffText,
  parseOutputsJsonl,
} from "./diff.js";

function usage(): string {
  return [
    "llmdiff — Zero-dependency LLM output diff & structural evaluator",
    "",
    "Usage:",
    "  llmdiff <before.jsonl> <after.jsonl> [options]",
    "  llmdiff --demo [options]",
    "",
    "Options:",
    "  --key <field>                  ID field name (default: id)",
    "  --output-field <field>         Output text field name (default: output)",
    "  --min-similarity <pct>         Fail if avg Jaccard similarity < pct (0-100)",
    "  --fail-on-json-regression      Fail if valid JSON outputs become invalid",
    "  --top <n>                      Number of worst drifts to show (default: 5)",
    "  --format <text|json|markdown>  Output format (default: text)",
    "  --out <file>                   Write output to file instead of stdout",
    "  --ci                           Exit 1 on violations",
    "  --demo                         Run built-in demo comparison",
    "  -h, --help                     Show this help",
  ].join("\n");
}

function main(): void {
  const args = process.argv.slice(2);
  const positionals: string[] = [];
  let demo = false;
  let ci = false;
  let keyField = "id";
  let outputField = "output";
  let minSimilarity: number | undefined;
  let failOnJsonRegression = false;
  let top = 5;
  let format: "text" | "json" | "markdown" = "text";
  let outPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      console.log(usage());
      return;
    } else if (a === "--demo") {
      demo = true;
    } else if (a === "--ci") {
      ci = true;
    } else if (a === "--fail-on-json-regression") {
      failOnJsonRegression = true;
    } else if (a === "--key") {
      keyField = args[++i];
    } else if (a === "--output-field") {
      outputField = args[++i];
    } else if (a === "--min-similarity") {
      const n = Number(args[++i]);
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("Invalid --min-similarity (0-100)");
      minSimilarity = n;
    } else if (a === "--top") {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("Invalid --top");
      top = n;
    } else if (a === "--format") {
      const f = args[++i];
      if (f !== "text" && f !== "json" && f !== "markdown") {
        throw new Error(`Unsupported --format: ${f ?? "(missing)"}`);
      }
      format = f;
    } else if (a === "--out") {
      outPath = args[++i];
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      positionals.push(a);
    }
  }

  if (!demo && positionals.length < 2) {
    console.error(usage());
    process.exit(1);
  }

  const beforeRaw = demo ? DEMO_BEFORE_JSONL : readFileSync(positionals[0], "utf8");
  const afterRaw = demo ? DEMO_AFTER_JSONL : readFileSync(positionals[1], "utf8");
  const report = diffOutputs(
    parseOutputsJsonl(beforeRaw, keyField, outputField),
    parseOutputsJsonl(afterRaw, keyField, outputField),
    { minSimilarity, failOnJsonRegression, top },
  );

  const output =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatDiffMarkdown(report)
        : formatDiffText(report);

  if (outPath) {
    writeFileSync(outPath, output + "\n", "utf8");
  } else {
    console.log(output);
  }

  if (ci && report.violations.length > 0) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
