# Scenario Matrix

This document describes supported runtime scenarios, required credentials, expected side effects, and fallback behavior.

## Credential and repository scenarios

| Scenario | Read behavior | Write behavior | Expected result |
| --- | --- | --- | --- |
| Public GitHub PR without `GITHUB_TOKEN` | Public REST endpoints | Disabled | Review commands can work until the anonymous rate limit is reached |
| Public GitHub PR with `GITHUB_TOKEN` | Authenticated REST endpoints | Available when explicitly requested | Higher rate limit and GitHub writes |
| Private GitHub PR with `GITHUB_TOKEN` | Authenticated REST endpoints | Available when explicitly requested | The token must have repository access |
| Missing `OPENROUTER_API_KEY` | GitHub data may be fetched | No model call | The command fails before model execution |
| Optional-content rate limit | PR and patch data may already exist | Not affected | File content, languages, commits, and context degrade where possible |
| Invalid URL | No API call | No side effect | The CLI returns a validation error |

## Review scenarios

| Scenario | Behavior |
| --- | --- |
| Small PR | Fetch head and base content, extend context, structure hunks, and review all reviewable files |
| Medium PR | Use bounded content fetching and token-aware batches, prioritizing repository languages and larger patches |
| Large PR | Split into batches, record unreviewed files, and report coverage |
| Generated or binary files | Skip lockfiles, maps, minified assets, media, fonts, snapshots, and build output |
| Deleted file | Exclude deletion-only content and report coverage |
| Deletion-only hunk | Remove the hunk unless the file also contains additions |
| Large individual patch | Drop full-file context, then clip or mark it according to configuration |
| No actionable finding | Return a clean review; never manufacture issues |
| Candidate false positive | Run reflection before aggregation |
| Missing line anchor | Keep the finding with null line fields |
| TODO scan | Include TODO file and line references |
| Review publishing | Use a normal comment by default; `--inline` uses the GitHub review API |
| Invalid inline anchor | Fall back to a normal comment when configured |

## Command scenarios

### `review`

```bash
pnpm review -- review <pr-url>
pnpm review -- review <pr-url> --publish
pnpm review -- review <pr-url> --publish --inline
```

These cover output-only, normal-comment, and inline-review modes.

### `improve`

```bash
pnpm review -- improve <pr-url>
pnpm review -- improve <pr-url> --publish --inline
```

The command reviews added lines only, then score-ranks, deduplicates, and threshold-filters suggestions.

### `describe`

```bash
pnpm review -- describe <pr-url>
pnpm review -- describe <pr-url> --publish --update-description
```

These cover output-only mode and explicit comment plus pull-request title/body updates.

### `ask` and `ask_line`

```bash
pnpm review -- ask <pr-url> "What is the main risk?"
pnpm review -- ask_line <pr-url> --file src/auth.ts --line 42 "Could this bypass authorization?"
```

Both commands answer from the PR diff and repository context. `ask_line` adds a bounded source window around the requested line.

### `add_docs`

```bash
pnpm review -- add_docs <pr-url>
pnpm review -- add_docs <pr-url> --publish --inline
```

Only fully visible undocumented components are considered; partial components do not receive guessed documentation.

### `generate_labels`

```bash
pnpm review -- generate_labels <pr-url>
pnpm review -- generate_labels <pr-url> --publish
```

These cover output-only mode and explicit label replacement through the GitHub Issues API.

### `similar_issue`

```bash
pnpm review -- similar_issue <issue-url>
```

The command retrieves recent issues and semantically ranks candidates without creating an index or writing to GitHub.

### `update_changelog`

```bash
pnpm review -- update_changelog <pr-url>
pnpm review -- update_changelog <pr-url> --push
```

These cover changelog generation and explicit writing to the pull request head branch.

### `help`, `help_docs`, and `config`

```bash
pnpm review -- help "How does inline publishing work?"
pnpm review -- help_docs "Which files configure review limits?"
pnpm review -- config
```

Help commands use local repository documentation. `config` is deterministic and does not call the model.

## Configuration scenarios

Copy `.pr_agent.toml.example` to `.pr_agent.toml`. Environment variables take precedence for the OpenRouter model, token budget, finding limit, and extra instructions. Other controls include patch context lines, large-patch policy, suggestion threshold, context file and line limits, and invalid-inline fallback.

## Studio and deployment scenarios

Run `pnpm dev` and open `http://localhost:4111` to use Mastra Studio. `pnpm build` emits `.mastra/output`. A production webhook, GitHub App, and automatic event trigger are outside this MVP; the supported entry points are the CLI and Studio.
