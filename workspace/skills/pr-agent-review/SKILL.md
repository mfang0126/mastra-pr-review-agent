---
name: pr-agent-review
description: Preserve PR-Agent-style review, improvement, description, question, and coverage contracts.
---

# PR-Agent Compatibility

This MVP mirrors the useful PR-Agent review contracts:

- `/review`: score, verdict, key issues, security, tests, review effort, contribution estimate, TODO scan, split recommendation, and coverage footer.
- `/improve`: actionable suggestions with existing code, improved code, line anchors, utility score, and a second-pass filter.
- `/describe`: title, type, summary, walkthrough, labels, and optional Mermaid diagram.
- `/ask` and `/ask_line`: answer questions against the PR diff and selected line context.
- `/add_docs`, `/generate_labels`, `/similar_issue`, `/update_changelog`, `/help`, `/help_docs`, and `/config` are also available from the CLI.
- `--publish` uses GitHub issue comments; `--inline` uses GitHub review comments with a safe comment fallback; write-back actions require `GITHUB_TOKEN`.

The diff harness follows PR-Agent's high-level strategy: remove deletion-only hunks, prioritize additions, sort by language and patch size, fit token-aware batches, and report skipped/unreviewed files explicitly.
