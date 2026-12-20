# llmdiff

[![npm version](https://img.shields.io/npm/v/@farryq/llmdiff)](https://www.npmjs.com/package/@farryq/llmdiff)
[![CI](https://github.com/farryq/llmdiff/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/llmdiff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency LLM response diff & structural evaluator. Compare two keyed JSONL output files to measure exact match %, normalized match %, Jaccard token similarity, length drift, and JSON-validity regressions in CI.

## Install

```bash
npx @farryq/llmdiff --demo
# or globally
npm install -g @farryq/llmdiff
```

## Usage

```bash
# Compare baseline vs candidate outputs
llmdiff baseline.jsonl candidate.jsonl

# Enforce CI gates
llmdiff baseline.jsonl candidate.jsonl \
  --min-similarity 85 \
  --fail-on-json-regression \
  --ci

# Output Markdown for $GITHUB_STEP_SUMMARY or JSON
llmdiff baseline.jsonl candidate.jsonl --format markdown
llmdiff baseline.jsonl candidate.jsonl --format json
```

## GitHub Action

```yaml
- uses: farryq/llmdiff@v0.2.0
  with:
    before: baseline.jsonl
    after: candidate.jsonl
    min-similarity: "85"
    fail-on-json-regression: "true"
```

## Related Tools

- [`@farryq/evaldiff`](https://github.com/farryq/evaldiff) — Exact McNemar significance diff for LLM evals
- [`@farryq/evalrank`](https://github.com/farryq/evalrank) — Pairwise LLM/Agent eval Elo ranker & win-rate gate
- [`@farryq/evalcost`](https://github.com/farryq/evalcost) — LLM eval cost analyzer & `$/pass` CI regression gate
- [`@farryq/jsonldiff`](https://github.com/farryq/jsonldiff) — Keyed JSONL row diff CLI

## License

MIT © farryq
