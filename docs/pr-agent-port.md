# PR-Agent Porting Notes

This project uses the local `/Users/mingfang/code/pr-agent` clone as the behavioral reference and the Mastra official GitHub review template as the runtime foundation. The port keeps behavior that is useful and stable in a TypeScript/Mastra MVP. It does not force Python-only providers, Jinja2, YAML repair, or an external vector database into the runtime.

## Runtime capabilities ported

| PR-Agent source capability | Mastra implementation |
| --- | --- |
| `pr_reviewer_prompts.toml` review contract | `src/mastra/lib/prompts.ts`: structured diff contract, review, reflection, and aggregate prompts |
| `pr_code_suggestions_prompts.toml` | `buildImprovePrompt` plus a second-pass reflection |
| `pr_description_prompts.toml` | `buildDescribePrompt`: type, summary, walkthrough, labels, and Mermaid |
| `pr_questions_prompts.toml` and `pr_line_questions_prompts.toml` | `buildAskPrompt` plus `getLineContext` |
| `pr_update_changelog_prompts.toml` | `runUpdateChangelog`, with comment or branch write-back modes |
| `pr_add_docs.toml` | `runAddDocs`, with output or inline documentation suggestions |
| `pr_processing.py` | `compressFiles`: language priority, token sorting, budgets, batches, and coverage |
| `git_patch_processing.py` | `extendPatchWithContext`, `removeDeletionOnlyHunks`, and `toStructuredHunks` |
| `token_handler.py` | `token.ts`: model-aware tokenizer, estimation factor, and context limit |
| `language_handler.py` | `fetchRepositoryLanguages` plus language priorities |
| `skills_loader.py` and repository context | Mastra `Workspace`, local skills, and repository instruction files |
| GitHub comment/review/labels/description/file update APIs | `src/mastra/lib/github.ts`; reads may be anonymous, writes require `GITHUB_TOKEN` |
| `pr_generate_labels.py` | `generate_labels` command |
| Useful behavior from `pr_similar_issue.py` | `similar_issue`: GitHub issue listing plus LLM semantic filtering, without Qdrant |
| `pr_help_message.py` and `pr_help_docs.py` | `help` and `help_docs`: local documentation only |

## Available commands

```text
review             Review, reflect, aggregate, and report coverage.
improve            Generate and filter code suggestions.
describe           Generate title, type, summary, walkthrough, labels, and diagram.
ask                Answer a question about a pull request.
ask_line           Answer a question about a selected file and line.
add_docs           Generate inline documentation suggestions.
generate_labels    Generate semantic pull-request labels.
similar_issue      Find semantically related repository issues.
update_changelog   Generate a changelog entry; --push updates the PR head branch.
help               Answer from local project documentation.
help_docs          Safe local-documentation help alias.
config             Print effective configuration.
```

All commands can run in output-only mode. `review`, `improve`, and `add_docs` support `--inline`. Normal `--publish` posts a PR comment. `describe --update-description` updates the PR description. `generate_labels --publish` applies labels. `update_changelog --push` writes the file to the PR head branch.

## Deliberately excluded from the MVP

- GitLab, Bitbucket, Azure DevOps, Gerrit, Gitea, and CodeCommit providers are platform SDK, authentication, and event-protocol bindings rather than reusable review logic. The provider boundary is centralized in `lib/github.ts` so another provider can be added later.
- Webhooks, GitHub Apps, GitHub Actions, and Docker entrypoints are deployment integrations. Mastra CLI and Studio provide the local runtime and feedback loop for this MVP.
- The Qdrant/SQLite vector index from `pr_similar_issue.py` is replaced with small-repository issue retrieval and model ranking to avoid database operations.
- Upstream `/help_docs` is currently disabled because of a credential-exposure concern. This implementation only reads local project documentation and never fetches arbitrary external URLs.
- Python YAML repair, Jinja2 rendering, and LiteLLM fallback are replaced by Mastra structured output, TypeScript prompt builders, and OpenRouter model configuration.

## Security and write behavior

Reading public pull requests and issues does not require a token, although GitHub's anonymous rate limit is lower. Writing comments, inline reviews, labels, PR descriptions, or repository files requires an explicit `GITHUB_TOKEN` and an explicit CLI flag. API keys are loaded from the environment and are never written to source files, test fixtures, or generated output.

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The test PR and smoke-test record is maintained in [test-prs.md](test-prs.md). The complete scenario matrix is in [scenarios.md](scenarios.md).
