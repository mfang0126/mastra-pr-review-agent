# Mastra PR Review Agent

An English-first Mastra MVP that recreates the useful PR review loops from [The-PR-Agent/pr-agent](https://github.com/The-PR-Agent/pr-agent) on top of the current Mastra runtime. It uses OpenRouter for model calls, GitHub's REST API for repository data, Mastra workflows for repeatable orchestration, and repository-local skills for review rules.

The implementation is intentionally small but covers the complete read, analyze, format, and optional publish loop for the supported GitHub commands.

## Current status

- Mastra `1.27.2` with `@mastra/core 1.63.2` and OpenRouter is wired up.
- The review workflow includes diff fetching, context extension, token-aware batching, generated-file filtering, TODO extraction, skill loading, self-reflection, structured aggregation, and coverage reporting.
- Supported commands include `review`, `improve`, `describe`, `ask`, `ask_line`, `add_docs`, `generate_labels`, `similar_issue`, `update_changelog`, `help`, `help_docs`, and `config`.
- Publishing is opt-in. Normal comments, inline reviews, labels, pull-request title/body updates, and changelog writes require explicit flags and `GITHUB_TOKEN`.
- The test PR fixture and scenario matrix are documented in [docs/test-prs.md](docs/test-prs.md) and [docs/scenarios.md](docs/scenarios.md).

GitLab, Bitbucket, Azure DevOps, production webhooks, and automatic GitHub App triggers are outside this MVP.

## Requirements

- Node.js 20 or newer
- pnpm
- An OpenRouter API key
- A GitHub token only when reading private repositories or publishing changes

## Setup

```bash
pnpm install
cp .env.example .env
```

Set the following variables in `.env` or export them in the shell:

```bash
OPENROUTER_API_KEY=your-openrouter-key
OPENROUTER_MODEL=anthropic/claude-sonnet-4
GITHUB_TOKEN=optional-token-for-private-repos-and-publishing
```

The local smoke-test convention reads `OPENROUTER_API_KEY` from `~/.hermes/.env` without printing it or copying it into the repository.

Optional repository-level settings can be enabled by copying `.pr_agent.toml.example` to `.pr_agent.toml`. Environment variables override model, token budget, finding limit, and extra instructions.

## CLI

Run the CLI through the package script:

```bash
pnpm review -- <command> <arguments>
```

Examples:

```bash
# Review a pull request without writing to GitHub
pnpm review -- review https://github.com/owner/repo/pull/123

# Publish a normal review comment
pnpm review -- review https://github.com/owner/repo/pull/123 --publish

# Publish an inline GitHub review, with normal-comment fallback when configured
pnpm review -- review https://github.com/owner/repo/pull/123 --publish --inline

# Generate suggestions for added lines
pnpm review -- improve https://github.com/owner/repo/pull/123

# Summarize and optionally update a pull request
pnpm review -- describe https://github.com/owner/repo/pull/123
pnpm review -- describe https://github.com/owner/repo/pull/123 --publish --update-description

# Ask a question grounded in the PR
pnpm review -- ask https://github.com/owner/repo/pull/123 "What is the main risk?"
pnpm review -- ask_line https://github.com/owner/repo/pull/123 --file src/auth.ts --line 42 "Could this bypass authorization?"

# Generate labels or a changelog entry
pnpm review -- generate_labels https://github.com/owner/repo/pull/123
pnpm review -- update_changelog https://github.com/owner/repo/pull/123
```

See [docs/scenarios.md](docs/scenarios.md) for every command, credential mode, edge case, and side effect.

## Studio

```bash
pnpm dev
```

Open `http://localhost:4111` to inspect the Mastra agents and workflows in Studio. `pnpm build` produces the deployable Mastra output under `.mastra/output`.

## Repository skills

The review workflow loads repository-local skills from `workspace/skills/`:

- `code-standards` for maintainability and correctness
- `security-review` for security regressions
- `performance-review` for costly patterns
- `pr-agent-review` for PR-Agent-style review priorities and output constraints

Each skill uses Mastra-compatible `SKILL.md` frontmatter and can include reference checklists. The project also follows the official [Mastra skills repository](https://github.com/mastra-ai/skills) as the current API and workflow reference.

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The local deterministic suite covers diff numbering, deletion handling, context extension, token batching, generated-file filtering, TODO extraction, GitHub URL parsing, and PR-Agent configuration mapping.

## Public repository status

This workspace is currently a local folder, not an initialized Git repository. It has no GitHub remote and is therefore not public yet. No public repository was created automatically because the target GitHub owner and repository name were not specified.

To publish it later, initialize Git, create a public GitHub repository under the intended owner, add it as `origin`, review the files and licenses, then push the branch. Do not commit `.env`, API keys, GitHub tokens, or generated Mastra state.

## References

- [The PR Agent](https://github.com/The-PR-Agent/pr-agent)
- [Mastra official skills](https://github.com/mastra-ai/skills)
- [Mastra GitHub review template](https://github.com/mastra-ai/template-github-review-agent)
- [PR-Agent porting notes](docs/pr-agent-port.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
