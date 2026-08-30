# Code Review Agent — Project Status

> Updated: 2026-08-31

## Current implementation

The Mastra MVP is implemented and the main PR-Agent-inspired review loops run end to end:

- Mastra `1.27.2`, `@mastra/core 1.63.2`, and the OpenRouter provider are connected.
- GitHub pull-request data is fetched, normalized, context-expanded, token-budgeted, batched, reviewed, reflected on, aggregated, and rendered as Markdown.
- The workflow filters generated and binary files, handles deletion-only hunks, extracts TODOs, loads repository skills, and reports review coverage.
- The CLI supports `review`, `improve`, `describe`, `ask`, `ask_line`, `add_docs`, `generate_labels`, `similar_issue`, `update_changelog`, `help`, `help_docs`, and `config`.
- `--publish` enables explicit GitHub writes. `--inline` uses the GitHub review API; labels, pull-request metadata, and changelog writes are separately gated.
- The official Mastra workspace-skill shape is used under `workspace/skills/`.
- The canonical public smoke input is preserved in [docs/test-prs.md](docs/test-prs.md), and all supported edge cases are listed in [docs/scenarios.md](docs/scenarios.md).

## Scope

The current MVP targets GitHub and OpenRouter. GitLab, Bitbucket, Azure DevOps, production webhooks, automatic GitHub App triggers, and AWS Bedrock are planned adapter work rather than current runtime capabilities.

Bedrock can be added behind the same model boundary later, but the present implementation intentionally uses the OpenRouter key available in the local development environment.

## Ported design assets

The implementation takes the following behavior from the cloned PR-Agent source and re-expresses it in TypeScript and Mastra primitives:

| PR-Agent asset | Mastra implementation |
| --- | --- |
| Review prompt contract | `src/mastra/lib/prompts.ts` and workflow agent instructions |
| Diff compression and prioritization | `src/mastra/lib/diff.ts` with `js-tiktoken` |
| Patch context extension | Unified-diff parsing and GitHub content fetching |
| Deletion-only hunk handling | Deterministic diff preprocessing |
| Review and suggestion schemas | Zod structured output |
| Repository rules | `workspace/skills/*/SKILL.md` and references |
| GitHub provider | `src/mastra/lib/github.ts` and thin tools |
| Command surface | `scripts/review.ts` and command-specific workflow branches |

The port preserves the useful behavior and contracts without copying the original Python runtime or its provider layer. License and attribution notes are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Validation

The required local gates are:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The deterministic test suite currently covers diff numbering, deletion handling, hunk rendering, context extension, batching, generated-file filtering, TODO extraction, GitHub URL parsing, and configuration mapping. The public smoke record covers `review`, `improve`, `describe`, `generate_labels`, and `update_changelog`.

## Repository visibility

The project is now published at [mfang0126/mastra-pr-review-agent](https://github.com/mfang0126/mastra-pr-review-agent) as a public GitHub repository. Self-test pull request [#1](https://github.com/mfang0126/mastra-pr-review-agent/pull/1) remains open as a repeatable fixture and must not be merged.

## Next steps

1. Add a disposable fork fixture for safe write-path tests.
2. Add GitHub webhook or App delivery once an operational deployment target is chosen.
3. Add an AWS Bedrock provider adapter when the company AWS account and model access are confirmed.
4. Compare outputs against archived PR-Agent runs on a larger historical PR set.
