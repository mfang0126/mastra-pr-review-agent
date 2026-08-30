# Mastra PR Review Agent

## Project boundaries

- `src/mastra/agents/` contains open-ended decisions and Studio entry points.
- `src/mastra/workflows/` contains repeatable, persistent PR review orchestration.
- `src/mastra/tools/` contains thin adapters for GitHub and other external side effects.
- `src/mastra/lib/` contains pure functions, schemas, configuration, and API clients.
- `workspace/skills/` contains repository coding, security, performance, and PR-Agent review rules.
- `scripts/` contains the local CLI harness; `tests/` contains deterministic tests.

## Common commands

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm dev
pnpm review -- review https://github.com/owner/repo/pull/123
```

## Rules

- Verify Mastra APIs against the installed package docs/types and the official `mastra` skill; do not guess from memory.
- All LLM calls use `OPENROUTER_API_KEY`; never write secrets to the repository or test fixtures.
- Review only issues introduced by the PR. Do not manufacture findings without a concrete trigger.
- Every finding must include a changed file and a new-file line range, or explicitly use `null` when it cannot be located.
- Public GitHub reads may work without a token. Publishing requires explicit `--publish` and `GITHUB_TOKEN`.
- Add deterministic tests before changing core workflow logic.
- Keep test PR URLs and smoke-test records in `docs/test-prs.md`; do not delete them when refreshing implementation code.

## Required verification

Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` before handing off work. OpenRouter smoke tests may read `~/.hermes/.env`, but must never print secret values.

Official Mastra skill: `npx skills add mastra-ai/skills`. It is already available in the local agent environment. After upgrading Mastra, inspect `node_modules/@mastra/core/dist/docs/` before changing APIs.
