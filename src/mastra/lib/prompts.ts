import type { FileEntry, PR } from "./schemas";
import { config } from "./config";
import { composeReviewContext } from "./skills";

export const PR_AGENT_DIFF_FORMAT = `The diff uses PR-Agent's structured format:
- Each file starts with \`## File: 'path'\`.
- Each hunk has \`__new hunk__\` for the post-change code and, when applicable, \`__old hunk__\` for removed code.
- New-hunk lines have new-file line numbers; the number is metadata, not source code.
- Only lines prefixed with \`+\` are newly added. Use context and removed lines only to understand behavior.
- The input may omit files or hunks because of a token budget; never infer unseen code.`;

function prHeader(pr: PR): string {
  return `## PR Context
- Title: ${pr.title}
- Author: ${pr.author}
- Branch: ${pr.headBranch} → ${pr.baseBranch}
- Stats: +${pr.additions}/-${pr.deletions} across ${pr.changedFiles} files
- Description: ${pr.body || "(no description)"}`;
}

export const REVIEW_AGENT_INSTRUCTIONS = `You are PR-Reviewer, an expert pull-request reviewer. Review only changes introduced by the PR, prioritizing concrete bugs, security vulnerabilities, data loss, correctness, and significant performance regressions over style preferences.

${PR_AGENT_DIFF_FORMAT}

Rules:
- Inspect added lines first; use removed/context lines only to understand behavior.
- Every finding must reference a changed file and precise new-file line range when possible.
- Report only discrete, actionable findings with a realistic trigger scenario. Do not speculate or invent unseen code.
- Keep severity accurate: critical means merge-blocking, warning means meaningful risk, suggestion means non-blocking improvement.
- Check code quality, security, performance, tests, TODOs, ticket compliance when ticket context exists, and whether the PR could be split.
- A clean review is valid: do not manufacture findings.
- Return data that matches the supplied structured schema exactly.`;

export function buildBatchReviewPrompt(
  pr: PR,
  batch: { diffText: string; index: number; total: number },
  context: string,
  reviewDepth: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

## Review Depth
${reviewDepth}

## Workspace skills and repository rules
${context || "(No additional skills or repository rules were provided.)"}

## Changed files — batch ${batch.index}/${batch.total}
${batch.diffText}

Return findings for this batch only. Include security and performance notes even when the arrays are empty. Do not repeat a positive note as a finding.
${config.extraInstructions ? `\n## Extra instructions\n${config.extraInstructions}` : ""}`;
}

export function buildReflectionPrompt(
  pr: PR,
  findings: unknown,
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

You are the second-pass reviewer. The candidate findings below were produced by another reviewer. Remove false positives, vague advice, duplicate issues, and findings that are not introduced by this PR. Keep only issues that have a concrete trigger and precise changed-line reference. Do not invent new findings. Preserve or improve severity and confidence.\n\n## Rules\n${context || "(No additional rules.)"}\n\n## Candidate findings\n${JSON.stringify(findings, null, 2)}\n\nReturn the corrected findings array and no prose.`;
}

export function buildAggregatePrompt(
  pr: PR,
  findings: unknown,
  notes: { security: string[]; performance: string[]; positive: string[] },
  files: {
    reviewed: string[];
    skipped: string[];
    deleted: string[];
    unreviewed: string[];
  },
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

## Workspace skills and repository rules
${context || "(No additional rules.)"}

## Reviewed files
${files.reviewed.join(", ") || "None"}

## Skipped/deleted/unreviewed files
- Skipped: ${files.skipped.join(", ") || "None"}
- Deleted: ${files.deleted.join(", ") || "None"}
- Unreviewed because of the configured budget: ${files.unreviewed.join(", ") || "None"}

## Candidate findings after reflection
${JSON.stringify(findings, null, 2)}

## Batch notes
- Security: ${JSON.stringify(notes.security)}
- Performance: ${JSON.stringify(notes.performance)}
- Positive: ${JSON.stringify(notes.positive)}

Produce a complete PR-Agent-style review. Include score 0–100, APPROVE/REQUEST_CHANGES/COMMENT verdict, relevant-tests status, review effort 1–5, contribution time estimate, concise categorized key issues, security and performance sections, suggestions, positives, TODO scan, and up to three independent sub-PR suggestions. Deduplicate issues and never add a finding without a concrete changed-file reference. Use the supplied reviewed/skipped/unreviewed file lists exactly.`;
}

export function buildImprovePrompt(
  pr: PR,
  diffText: string,
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

You are the PR author-facing improvement assistant. Suggest concrete improvements only for newly added lines. Prefer bug, security, performance, correctness, and meaningful maintainability improvements; do not nitpick formatting, imports, comments, or type annotations. Each suggestion must include a short existing snippet, an actionable explanation, an improved code snippet, changed-line range, category, and a 0–10 confidence/utility score. Return an empty list when no useful suggestion exists.

## Workspace skills and repository rules
${context || "(No additional rules.)"}

## Diff
${diffText}${config.extraInstructions ? `\n\n## Extra instructions\n${config.extraInstructions}` : ""}`;
}

export function buildImproveReflectionPrompt(
  suggestions: unknown,
  context: string,
): string {
  return `Filter and rank these code suggestions. Keep only actionable suggestions grounded in the new diff. Reject duplicates, style-only advice, suggestions already implemented, and uncertain claims. Score each from 0–10 and sort highest first. Return the corrected array only.\n\n## Rules\n${context || "(No additional rules.)"}\n\n## Suggestions\n${JSON.stringify(suggestions, null, 2)}`;
}

export function buildDescribePrompt(
  pr: PR,
  diffText: string,
  context: string,
  commitMessages = "",
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

Generate a PR-Agent-style description from the diff: a concise title, one PR type, a summary, a per-file changes walkthrough, suggested labels, and a Mermaid flowchart when the change has meaningful component interactions. Preserve the author's intent and do not claim behavior not supported by the diff.

## Workspace skills and repository rules
${context || "(No additional rules.)"}

## Commit messages
${commitMessages || "(No commit messages were available.)"}

## Diff
${diffText}${config.extraInstructions ? `\n\n## Extra instructions\n${config.extraInstructions}` : ""}`;
}

export function buildAskPrompt(
  pr: PR,
  diffText: string,
  question: string,
  context: string,
  lineContext?: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

Answer the user's question about this PR using only the supplied diff and context. Explain uncertainty instead of guessing. Cite relevant file paths and line numbers when available.\n\n## User question\n${question}\n\n${lineContext ? `## Selected line context\n${lineContext}\n\n` : ""}## Workspace skills and repository rules\n${context || "(No additional rules.)"}\n\n## Diff\n${diffText}`;
}

export function buildLabelsPrompt(
  pr: PR,
  diffText: string,
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

Choose a small set of semantic GitHub labels for this PR. Prefer labels such as bug, enhancement, documentation, tests, refactor, performance, security, dependencies, configuration, or other labels already present in the repository. Return only labels that are supported by the diff, deduplicated and lowercase where possible. Do not invent issue labels for uncertain concerns.

## Workspace skills and repository rules
${context || "(No additional rules.)"}

## Diff
${diffText}${config.extraInstructions ? `\n\n## Extra instructions\n${config.extraInstructions}` : ""}`;
}

export function buildChangelogPrompt(
  pr: PR,
  diffText: string,
  existingChangelog: string,
  commitMessages: string,
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

You are PR-Changelog-Updater. Write only the brief new Markdown entry to prepend to CHANGELOG.md. Follow the existing format, do not repeat entries, stay within 3–4 short lines, and describe user-visible change groups rather than implementation details. Do not include a preamble or code fence.

## Existing CHANGELOG.md (context only)
${existingChangelog || "(No changelog exists yet.)"}

## Commit messages
${commitMessages || "(No commit messages were available.)"}

## Repository rules
${context || "(No additional rules.)"}

## Diff
${diffText}`;
}

export function buildDocsPrompt(
  pr: PR,
  diffText: string,
  context: string,
): string {
  return `${prHeader(pr)}

${PR_AGENT_DIFF_FORMAT}

You are PR-Doc. Find newly added, fully visible functions, methods, classes, or components that lack documentation. Return suggestions only when the complete component is visible in the new hunk. Use the language's standard documentation syntax, preserve indentation, and place documentation before or after the referenced line as appropriate. Ignore already documented components and partial hunks.

## Workspace skills and repository rules
${context || "(No additional rules.)"}

## Diff
${diffText}`;
}

export function buildHelpPrompt(
  question: string,
  documentation: string,
): string {
  return `You are PR-Agent's help assistant. Answer the user's question briefly using only the supplied local project documentation. Prioritize review, improve, and describe behavior. If the documentation is insufficient, say what information is missing. Return the answer and the most relevant headings.

## User question
${question}

## Documentation
${documentation}`;
}

export function buildSimilarIssuePrompt(
  issue: { title: string; body: string | null },
  candidates: unknown,
): string {
  return `You are PR-Agent's similar-issue assistant. Compare the target issue with the candidate repository issues. Return only genuinely related issues, ranked by semantic similarity. Do not match solely on shared generic words, and explain the concrete overlap. Keep at most five matches.

## Target issue
Title: ${issue.title}
Body: ${issue.body || "(no description)"}

## Candidate issues
${JSON.stringify(candidates, null, 2)}`;
}

export function reviewDepth(fileCount: number): string {
  if (fileCount <= 6)
    return "DETAILED — review every changed line and edge case.";
  if (fileCount <= 20)
    return "FOCUSED — prioritize correctness, architecture, tests, security, and performance; skip minor nits.";
  return "HIGH-LEVEL — focus on critical bugs, security vulnerabilities, data loss, and major design risks.";
}

export function buildFileList(entries: FileEntry[]): string {
  return entries
    .map((file) => `${file.filename} (+${file.additions}/-${file.deletions})`)
    .join(", ");
}
