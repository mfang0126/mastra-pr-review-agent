# Code Review Agent Research Brief

> English version updated: 2026-08-31

## Executive summary

The practical path is a small, self-hosted Mastra application that borrows the useful review behavior of [The-PR-Agent/pr-agent](https://github.com/The-PR-Agent/pr-agent), uses the official [Mastra skills repository](https://github.com/mastra-ai/skills) for current workspace-skill conventions, and keeps GitHub writes explicitly opt-in.

The MVP is now implemented for GitHub pull requests. It has a deterministic preprocessing layer, Mastra agents and workflows, OpenRouter model calls, local review skills, structured Zod output, and a CLI that can run output-only or publish selected results. A public read-only pull request is retained as a repeatable smoke fixture.

The project is now published at [mfang0126/mastra-pr-review-agent](https://github.com/mfang0126/mastra-pr-review-agent) as a public repository. Self-test pull request [#1](https://github.com/mfang0126/mastra-pr-review-agent/pull/1) remains open as a repeatable fixture. Source provenance and third-party notices are documented in the repository.

## 1. Research question

The goal was to determine whether the useful parts of a production-style PR review agent could be reproduced as a simple Mastra MVP, using the cloned PR-Agent source as a behavioral reference and the OpenRouter key already available in the local environment.

The success criteria were:

1. Read a public GitHub pull request.
2. Preserve the important PR-Agent review behaviors: context, compression, batching, skills, reflection, structured findings, and coverage.
3. Support the main review-adjacent command loops.
4. Keep write operations explicit and safe.
5. Run deterministic tests and a real model smoke test.
6. Document supported scenarios and retain test PR inputs.

## 2. Reference projects

### 2.1 The PR Agent

The cloned project provides a mature command surface and several implementation ideas worth retaining:

- review and code-suggestion prompts
- diff context extension and token-aware compression
- file ordering and large-pull-request batching
- generated-file and binary-file filtering
- self-reflection before final aggregation
- repository context and custom instruction loading
- structured review output rendered as GitHub-flavored Markdown
- optional publishing to GitHub and other providers

The upstream project also includes provider adapters, webhook servers, deployment wrappers, credential handling, and many product-specific integrations. Those are useful reference material but are not all required for a minimal Mastra runtime.

### 2.2 Mastra official assets

Mastra provides the framework boundaries that fit this problem:

- agents for open-ended review decisions
- workflows for repeatable, persistent orchestration
- tools for narrow external side effects
- structured output through schemas
- workspace skills for repository-specific review rules
- Studio for local execution and trace inspection

The official Mastra GitHub review template is a useful architecture reference. The local MVP keeps the same general split while adding PR-Agent-inspired preprocessing and command coverage.

## 3. Architecture decision

The simplest useful architecture has three layers:

```text
GitHub REST API
        |
        v
Deterministic preparation: URL parsing, file filtering, context, tokens, batches
        |
        v
Mastra agents/workflows: review, reflection, aggregation, formatting
        |
        v
CLI output or explicitly gated GitHub write
```

The deterministic layer owns anything that should be stable and testable: parsing, line numbering, deletion-only handling, file filtering, token budgets, and coverage. The model owns interpretation: whether a change is risky, how to explain it, and which labels or documentation suggestions are useful.

This boundary avoids putting the entire product inside one prompt and makes regression tests meaningful.

## 4. Implemented MVP

### 4.1 Repository layout

```text
src/mastra/
├── agents/       Studio-facing agents
├── workflows/    repeatable review orchestration
├── tools/        GitHub and other external side-effect adapters
├── lib/          schemas, prompts, configuration, diff, token, and API helpers
└── index.ts      Mastra registration

workspace/skills/  repository-local review rules
scripts/           CLI harness
tests/             deterministic tests
docs/              scenario matrix, test PR registry, and porting notes
```

### 4.2 Supported commands

| Command | Purpose | Write behavior |
| --- | --- | --- |
| `review` | Full PR review with reflection, aggregation, and coverage | Comment or inline review when explicitly published |
| `improve` | Suggestions focused on added lines | Comment or inline review when explicitly published |
| `describe` | PR title, summary, walkthrough, labels, and diagram | Comment and metadata update behind separate flags |
| `ask` | Question answering grounded in the PR | Output only by default |
| `ask_line` | Question answering with a bounded line context | Output only by default |
| `add_docs` | Documentation suggestions for fully visible components | Explicit review publication |
| `generate_labels` | Semantic label generation | Explicit label replacement |
| `similar_issue` | Retrieval and ranking of recent similar issues | No write |
| `update_changelog` | Changelog entry generation | Explicit branch write with `--push` |
| `help` / `help_docs` | Answers from local documentation | No write |
| `config` | Effective configuration inspection | No write |

### 4.3 Review pipeline

The main review flow is:

1. Parse and validate the pull-request URL.
2. Fetch PR metadata, changed files, patches, commits, and available repository context.
3. Identify repository languages and prioritize reviewable files.
4. Filter generated, binary, minified, snapshot, lock, and build artifacts.
5. Extend hunk context from the base and head file contents when possible.
6. Remove deletion-only hunks from the model payload while retaining coverage information.
7. Estimate tokens and create bounded batches for large pull requests.
8. Run the review agent with repository skills and PR-Agent-inspired instructions.
9. Run a reflection pass to reject weak or unsupported candidates.
10. Aggregate findings, deduplicate them, normalize file and line anchors, and render Markdown.
11. Print the result, or publish only when an explicit write flag and token are present.

Every finding is expected to identify a changed file and new-file line range. If a reliable anchor is unavailable, the output uses `null` rather than inventing a line.

## 5. Behavior ported from PR-Agent

### 5.1 Prompt contracts

The useful prompt families were mapped to TypeScript prompt builders and agent instructions:

- review
- code suggestions
- suggestion reflection
- pull-request description
- general questions
- line-specific questions

The implementation preserves the important contract: findings should be actionable, grounded in the diff, limited to issues introduced by the PR, and rendered in a stable structure.

### 5.2 Compression and context

The port keeps the behavior that matters for large changes:

- prioritize added and changed content
- order files by repository language and patch size
- extend context only when content is available
- use hard and soft token thresholds
- downgrade overflow files to a compact list
- split large requests into multiple review batches
- report files that were not fully reviewed

Thresholds and limits are configuration rather than hidden constants wherever practical.

### 5.3 Skills and repository rules

The local skill set contains:

- `code-standards`
- `security-review`
- `performance-review`
- `pr-agent-review`

Each skill is a directory with a Mastra-compatible `SKILL.md` and optional references. This makes repository rules inspectable, testable, and replaceable without changing the orchestration code.

### 5.4 Structured output

The MVP uses Zod schemas for review findings, suggestions, descriptions, labels, and command results. This replaces the need to copy upstream YAML repair utilities and gives the TypeScript caller a predictable result shape.

## 6. Credential and safety model

- `OPENROUTER_API_KEY` is required for model calls.
- `GITHUB_TOKEN` is optional for public read-only operations and required for private repositories or writes.
- `.env` files, `~/.hermes/.env`, and token values are never committed or printed.
- Normal execution is output-only.
- `--publish`, `--inline`, `--update-description`, `--push`, and label replacement are explicit write gates.
- Public test fixtures are read-only by default.
- Write-path testing should use a disposable fork.

The GitHub client also supports graceful degradation when optional endpoints are rate-limited: available PR metadata and patches can still be reviewed, while missing context is reported or omitted.

## 7. Test and smoke strategy

The deterministic suite covers:

- unified-diff line numbering
- deletion-only hunk removal
- structured hunk rendering
- old and new context extension
- token-aware batching
- generated-file filtering
- TODO extraction
- GitHub URL and issue URL parsing
- `.pr_agent.toml` mapping

The canonical public fixture is [mastra-ai/skills#12](https://github.com/mastra-ai/skills/pull/12). It is documentation-heavy and useful for exercising review, suggestions, descriptions, questions, labels, and changelog generation without modifying the upstream repository.

The smoke record is maintained in [docs/test-prs.md](docs/test-prs.md). The complete scenario matrix is in [docs/scenarios.md](docs/scenarios.md).

## 8. Verification status

The required validation commands are:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The MVP has passed these local gates and has also completed real OpenRouter smoke runs for the core read-only command loops. Build output and generated local state are excluded from the repository.

## 9. Known boundaries

The following are intentionally outside the MVP:

- GitLab, Bitbucket, Azure DevOps, Gerrit, and Gitea adapters
- production webhook and GitHub App delivery
- automatic event triggers
- persistent semantic issue indexing
- automatic code-fix branches
- organization-wide policy distribution
- AWS Bedrock runtime configuration

These can be added behind the existing provider, tool, and workflow boundaries. They do not need to be mixed into the first working review loop.

## 10. Recommended next steps

1. Create a disposable fork fixture and exercise every write gate safely.
2. Add an operational webhook or GitHub App only after deployment and permission requirements are known.
3. Add an AWS Bedrock model adapter when the target AWS account and model access are confirmed.
4. Archive representative historical PR inputs and compare this MVP with PR-Agent output.
5. Add provider adapters only when a real repository requires them.

## 11. Reference links

### Primary references

- [The-PR-Agent/pr-agent](https://github.com/The-PR-Agent/pr-agent)
- [Mastra official skills](https://github.com/mastra-ai/skills)
- [Mastra GitHub review template](https://github.com/mastra-ai/template-github-review-agent)
- [Mastra project structure](https://mastra.ai/reference/project-structure)
- [Mastra agents and tools](https://mastra.ai/docs/agents/using-tools/llms.txt)

### Local implementation notes

- [PR-Agent porting notes](docs/pr-agent-port.md)
- [Scenario matrix](docs/scenarios.md)
- [Test PR registry](docs/test-prs.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
