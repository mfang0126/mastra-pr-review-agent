# PR-Agent Source Analysis and Mastra Port Map

> Based on the cloned [The-PR-Agent/pr-agent](https://github.com/The-PR-Agent/pr-agent) source and the current Mastra MVP.

This document records which PR-Agent concepts are useful for the TypeScript port, where they live in the local implementation, and which parts remain outside the MVP.

## Upstream source inventory

The upstream project is organized around the following areas:

```text
pr_agent/
├── agent/                 command dispatch and request handling
├── algo/                  diff processing, token handling, context, and LLM adapters
│   ├── ai_handlers/       model-provider handlers
│   ├── pr_processing.py   compression and multi-batch orchestration
│   ├── token_handler.py   token counting and prompt rendering
│   ├── git_patch_processing.py
│   ├── language_handler.py
│   ├── file_filter.py
│   ├── repo_context.py
│   └── skills_loader.py
├── tools/                 command implementations such as review and improve
├── settings/              prompts and configuration
├── git_providers/         GitHub, GitLab, Bitbucket, Azure DevOps, and others
├── servers/               CLI, webhook, and deployment entry points
└── mosaico/               experimental architecture
```

The Mastra port deliberately keeps the behaviorally important processing and prompt contracts while replacing the Python runtime, YAML repair, and multi-provider shell with TypeScript, Zod, Mastra workflows, and a GitHub adapter.

## Extraction priorities

### Prompt contracts

The most valuable upstream prompt families are:

| Upstream asset | Port status |
| --- | --- |
| `pr_reviewer_prompts.toml` | Ported into `src/mastra/lib/prompts.ts` and review instructions |
| `code_suggestions/pr_code_suggestions_prompts.toml` | Ported into the `improve` contract |
| `code_suggestions/pr_code_suggestions_reflect_prompts.toml` | Ported into the reflection pass |
| `pr_description_prompts.toml` | Ported into the `describe` contract |
| `pr_line_questions_prompts.toml` | Ported into `ask_line` |
| `pr_questions_prompts.toml` | Ported into `ask` |

The port converts Jinja2-style variables into TypeScript template assembly and uses structured output schemas instead of relying on free-form YAML repair.

### Diff and token processing

The important upstream behavior is:

1. Fetch all changed files.
2. Order files using repository language frequency and patch size.
3. Extend patch context when source content is available.
4. Remove deletion-only hunks from the review payload while retaining coverage information.
5. Count tokens and apply hard and soft thresholds.
6. Preserve an overflow list of modified files.
7. Split large pull requests into bounded model calls.
8. Aggregate and reflect over candidate findings before rendering output.

The TypeScript equivalents are in `src/mastra/lib/diff.ts`, `src/mastra/lib/token.ts`, and the review workflow. `js-tiktoken` supplies token estimation.

### Configuration controls

The port keeps the controls that affect correctness, cost, and review noise:

- model and model token budget
- extra context lines before and after a hunk
- dynamic context limits
- large patch policy
- maximum findings
- suggestion score threshold
- maximum context files and lines
- invalid inline-anchor fallback
- repository-specific extra instructions

These are mapped through `src/mastra/lib/pr-agent-config.ts` and `.pr_agent.toml.example`.

## Mastra mapping

| PR-Agent concept | Mastra implementation | Status |
| --- | --- | --- |
| Python command dispatch | CLI command parser and workflow branches | Implemented |
| Prompt TOML and Jinja2 | Agent instructions and prompt builders | Implemented |
| `pr_processing.py` | Deterministic TypeScript diff and batching helpers | Implemented |
| `token_handler.py` | `js-tiktoken` token utility | Implemented |
| YAML repair | Zod structured output | Replaced |
| Git provider abstraction | GitHub REST client | GitHub MVP |
| Repository context | Local files plus GitHub content fetches | Implemented |
| Skills loader | Mastra workspace skills under `workspace/skills/` | Implemented |
| Long-running orchestration | Mastra workflow | Implemented |
| Webhook and GitHub App | Deployment adapter | Not in MVP |
| Multi-provider support | Additional adapters | Not in MVP |

## Local implementation inventory

```text
src/mastra/
├── agents/       Studio-facing agents and open-ended decisions
├── workflows/    repeatable review orchestration
├── tools/        thin external side-effect adapters
├── lib/          schemas, configuration, prompts, diff, token, and GitHub helpers
└── index.ts      Mastra registration

workspace/skills/
├── code-standards/
├── security-review/
├── performance-review/
└── pr-agent-review/

scripts/review.ts  local CLI harness
tests/              deterministic behavior tests
docs/               scenarios, test PRs, and porting notes
```

## Command coverage

| Command | Main capability | Write mode |
| --- | --- | --- |
| `review` | Full review, reflection, aggregation, and coverage | Comment or inline review with `--publish` |
| `improve` | Added-line code suggestions | Comment or inline review with `--publish` |
| `describe` | Title, summary, walkthrough, labels, and diagram | Comment and PR metadata with explicit flags |
| `ask` | Diff- and context-grounded question answering | No write by default |
| `ask_line` | Bounded line-specific question answering | No write by default |
| `add_docs` | Documentation suggestions for visible components | Comment or inline review with `--publish` |
| `generate_labels` | Semantic label generation | Label replacement with `--publish` |
| `similar_issue` | Recent issue retrieval and ranking | No write |
| `update_changelog` | Changelog entry generation | Branch write with `--push` |
| `help` / `help_docs` | Local documentation assistance | No write |
| `config` | Deterministic effective configuration view | No write |

Full command and edge-case coverage is documented in [docs/scenarios.md](docs/scenarios.md). The reusable public PR fixture and smoke record are in [docs/test-prs.md](docs/test-prs.md).

## Deliberately excluded upstream areas

| Area | Reason |
| --- | --- |
| Python provider implementations | The MVP uses one small GitHub REST adapter |
| YAML repair utilities | Zod structured output provides a typed replacement |
| Polling, webhook, and GitHub App shells | Mastra CLI and Studio are the current entry points |
| Identity and secret-provider packages | Environment variables and GitHub tokens are sufficient for the MVP |
| Experimental `mosaico` architecture | Not required for the review loop |
| Ticket compliance integrations | Product-specific and not required for baseline review parity |
| Persistent semantic issue index | `similar_issue` uses bounded retrieval and ranking for now |

## License and attribution boundary

The repository is an independent implementation. It uses public PR-Agent behavior and prompt contracts as references and preserves notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Before publishing, review any future direct source or prompt imports against the upstream license files.

## Repository status

The project is published at [mfang0126/mastra-pr-review-agent](https://github.com/mfang0126/mastra-pr-review-agent) as a public GitHub repository. Self-test pull request [#1](https://github.com/mfang0126/mastra-pr-review-agent/pull/1) remains open; review it as a fixture and do not merge it.
