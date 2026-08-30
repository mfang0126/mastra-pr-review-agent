# Test PRs and Smoke Tests

Test inputs are intentionally kept in the repository so future changes can be rerun against the same public behavior. These links are read-only fixtures; this project does not modify them.

## Canonical public test PR

- [mastra-ai/skills#12](https://github.com/mastra-ai/skills/pull/12)
  - Change shape: documentation-heavy pull request with multiple Markdown files and a skill metadata update.
  - Useful for: `review`, `improve`, `describe`, `ask`, `ask_line`, `generate_labels`, and `update_changelog`.
  - Expected characteristics: documentation classification, no source-code security regression, file walkthrough, label generation, and TODO detection in examples.

## Repository self-test PR

- [mfang0126/mastra-pr-review-agent#1](https://github.com/mfang0126/mastra-pr-review-agent/pull/1)
  - Branch: `test/self-review`
  - Change shape: intentionally unsafe outbound URL helper with a TODO marker.
  - Useful for: security findings, changed-file and new-file line anchors, TODO coverage, and an end-to-end review of this repository itself.
  - Keep open and do not merge; it is a repeatable review fixture.

## Smoke-test record

The canonical PR has been exercised with:

```text
review              passed: structured review, reflection, aggregation, and coverage
improve             passed: suggestions, second-pass filtering, and score ranking
describe            passed: title, type, summary, walkthrough, labels, and diagram
generate_labels     passed: semantic label output
update_changelog    passed: Markdown output with no repository write
self-review PR #1    passed: normal comment, formal review, and inline discussion
```

The smoke tests use `OPENROUTER_API_KEY` from `~/.hermes/.env`. GitHub write tests are intentionally not run against the public fixture by default. To test writes safely, use a disposable fork and provide `GITHUB_TOKEN` with explicit write flags.

For self-testing, GitHub rejects `REQUEST_CHANGES` when the reviewer is also the pull-request author. The implementation retries as a `COMMENT` review with inline comments before falling back to a normal issue comment; this behavior was verified on self-test PR #1.

## Deterministic local tests

`tests/` preserves fixtures for unified-diff numbering, deletion-only removal, structured hunk rendering, old and new context extension, batching and generated-file filtering, TODO extraction, GitHub URL parsing, and `.pr_agent.toml` mapping.

Run:

```bash
pnpm test
```
