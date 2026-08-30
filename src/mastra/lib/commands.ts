import { z } from "zod";
import { mastra } from "../index";
import {
  askAgent,
  changelogAgent,
  describeAgent,
  docsAgent,
  helpAgent,
  improveAgent,
  labelsAgent,
  similarIssueAgent,
} from "../agents/pr-command-agents";
import { assertModelCredentials, config } from "./config";
import {
  compressFiles,
  extendPatchWithContext,
  languageFromPath,
} from "./diff";
import {
  buildAskPrompt,
  buildChangelogPrompt,
  buildDescribePrompt,
  buildDocsPrompt,
  buildHelpPrompt,
  buildImprovePrompt,
  buildImproveReflectionPrompt,
  buildLabelsPrompt,
  buildSimilarIssuePrompt,
} from "./prompts";
import { composeReviewContext } from "./skills";
import {
  askOutputSchema,
  changelogOutputSchema,
  codeSuggestionSchema,
  documentationOutputSchema,
  describeOutputSchema,
  improveOutputSchema,
  labelsOutputSchema,
  helpOutputSchema,
  similarIssueOutputSchema,
  type FileEntry,
  type PR,
  type ReviewOutput,
} from "./schemas";
import {
  addIssueComment,
  createOrUpdatePullRequestFile,
  createPullRequestReview,
  fetchAllPRFiles,
  fetchFileContent,
  fetchIssue,
  fetchPullRequest,
  fetchPullRequestCommits,
  fetchRepositoryLanguages,
  fetchRepositoryContext,
  fetchRepositoryIssues,
  replacePullRequestLabels,
  updatePullRequestDescription,
} from "./github";
import { loadProjectDocumentation } from "./skills";

export interface PreparedCommandContext {
  owner: string;
  repo: string;
  pullNumber: number;
  pr: PR;
  entries: FileEntry[];
  context: string;
  diffText: string;
  commitMessages: string;
  languagePriorities: Record<string, number>;
}

export async function prepareCommandContext(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<PreparedCommandContext> {
  const [pr, files, languagePriorities, commitMessages] = await Promise.all([
    fetchPullRequest(owner, repo, pullNumber),
    fetchAllPRFiles(owner, repo, pullNumber),
    fetchRepositoryLanguages(owner, repo),
    fetchPullRequestCommits(owner, repo, pullNumber),
  ]);
  const entries: FileEntry[] = await Promise.all(
    files.map(async (file) => {
      if (files.length > 20 || !file.patch) return file;
      const [content, baseContent] = await Promise.all([
        fetchFileContent(owner, repo, file.filename, pr.headSha),
        fetchFileContent(
          owner,
          repo,
          file.previousFilename ?? file.filename,
          pr.baseBranch,
        ),
      ]);
      return {
        ...file,
        ...(content ? { content } : {}),
        ...(baseContent ? { baseContent } : {}),
      };
    }),
  );
  const extendedEntries = entries.map((file) => ({
    ...file,
    ...(file.patch
      ? {
          patch: extendPatchWithContext(
            file.patch,
            file.baseContent,
            file.content,
            config.patchExtraLinesBefore,
            config.patchExtraLinesAfter,
            file.filename,
          ),
        }
      : {}),
  }));
  const compressed = compressFiles(extendedEntries, {
    maxTokens: config.maxBatchTokens,
    maxFilesPerBatch: config.maxBatchFiles,
    includeFullContent: files.length <= 20,
    languagePriorities,
  });
  const diffText = compressed.batches
    .map((batch) => batch.diffText)
    .join("\n\n===== NEXT BATCH =====\n\n");
  const context = composeReviewContext(
    await fetchRepositoryContext(owner, repo, pr.headSha),
  );
  return {
    owner,
    repo,
    pullNumber,
    pr,
    entries: extendedEntries,
    context,
    diffText,
    commitMessages,
    languagePriorities,
  };
}

export async function runReviewWorkflow(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<ReviewOutput> {
  assertModelCredentials();
  const workflow = mastra.getWorkflow("prReviewWorkflow");
  const run = await workflow.createRun();
  const result = await run.start({ inputData: { owner, repo, pullNumber } });
  if (result.status === "success") return result.result;
  if (result.status === "failed") throw result.error;
  throw new Error(`Review workflow ended with status: ${result.status}`);
}

export async function runImprove(
  context: PreparedCommandContext,
): Promise<z.infer<typeof improveOutputSchema>> {
  assertModelCredentials();
  const compressed = compressFiles(context.entries, {
    maxTokens: config.maxBatchTokens,
    maxFilesPerBatch: config.maxBatchFiles,
    includeFullContent: context.entries.length <= 20,
  });
  const candidates: z.infer<typeof codeSuggestionSchema>[] = [];
  for (const batch of compressed.batches) {
    const response = await improveAgent.generate(
      buildImprovePrompt(context.pr, batch.diffText, context.context),
      {
        structuredOutput: {
          schema: improveOutputSchema,
          jsonPromptInjection: "auto",
        },
      },
    );
    candidates.push(...(response.object?.suggestions ?? []));
  }
  if (candidates.length === 0) return { suggestions: [] };
  const reflection = await improveAgent.generate(
    buildImproveReflectionPrompt(candidates, context.context),
    {
      structuredOutput: {
        schema: improveOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  const suggestions = (reflection.object?.suggestions ?? candidates)
    .sort((a, b) => b.score - a.score)
    .filter(
      (suggestion) =>
        suggestion.score >=
        config.prAgent.prCodeSuggestions.suggestionsScoreThreshold,
    )
    .filter(
      (suggestion, index, all) =>
        all.findIndex(
          (item) =>
            item.relevantFile === suggestion.relevantFile &&
            item.oneLiner === suggestion.oneLiner,
        ) === index,
    )
    .slice(
      0,
      Math.max(
        1,
        config.prAgent.prCodeSuggestions.maxNumberOfCalls *
          config.prAgent.prCodeSuggestions.numCodeSuggestionsPerChunk,
      ),
    );
  return { suggestions };
}

export async function runDescribe(
  context: PreparedCommandContext,
): Promise<z.infer<typeof describeOutputSchema>> {
  assertModelCredentials();
  const response = await describeAgent.generate(
    buildDescribePrompt(
      context.pr,
      context.diffText,
      context.context,
      context.commitMessages,
    ),
    {
      structuredOutput: {
        schema: describeOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error("The describe agent did not return structured output.");
  return response.object;
}

export async function runGenerateLabels(
  context: PreparedCommandContext,
): Promise<z.infer<typeof labelsOutputSchema>> {
  assertModelCredentials();
  const response = await labelsAgent.generate(
    buildLabelsPrompt(context.pr, context.diffText, context.context),
    {
      structuredOutput: {
        schema: labelsOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error("The labels agent did not return structured output.");
  return {
    ...response.object,
    labels: [
      ...new Set(
        response.object.labels.map((label) => label.trim()).filter(Boolean),
      ),
    ].slice(0, 10),
  };
}

export async function runUpdateChangelog(
  context: PreparedCommandContext,
): Promise<
  z.infer<typeof changelogOutputSchema> & { existing: string; updated: string }
> {
  assertModelCredentials();
  const existing =
    (await fetchFileContent(
      context.owner,
      context.repo,
      "CHANGELOG.md",
      context.pr.headSha,
    )) ?? "";
  const response = await changelogAgent.generate(
    buildChangelogPrompt(
      context.pr,
      context.diffText,
      existing.split(/\r?\n/).slice(0, 50).join("\n"),
      context.commitMessages,
      context.context,
    ),
  );
  let markdown = (response.text ?? "")
    .trim()
    .replace(/^```(?:markdown)?\s*/i, "")
    .replace(/\s*```$/, "");
  const lastHeading = Math.max(
    markdown.lastIndexOf("\n## "),
    markdown.lastIndexOf("\n# "),
  );
  if (lastHeading >= 0) markdown = markdown.slice(lastHeading + 1).trim();
  const separator = markdown.indexOf("\n---\n");
  if (separator >= 0) markdown = markdown.slice(separator + 5).trim();
  if (!markdown) throw new Error("The changelog agent returned empty output.");
  return {
    markdown,
    existing,
    updated: existing ? `${markdown}\n\n${existing}` : markdown,
  };
}

export async function runAddDocs(
  context: PreparedCommandContext,
): Promise<z.infer<typeof documentationOutputSchema>> {
  assertModelCredentials();
  const response = await docsAgent.generate(
    buildDocsPrompt(context.pr, context.diffText, context.context),
    {
      structuredOutput: {
        schema: documentationOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error("The docs agent did not return structured output.");
  return {
    suggestions: response.object.suggestions.filter((suggestion) =>
      context.entries.some((file) => file.filename === suggestion.relevantFile),
    ),
  };
}

export async function runHelp(
  question: string,
): Promise<z.infer<typeof helpOutputSchema>> {
  assertModelCredentials();
  const response = await helpAgent.generate(
    buildHelpPrompt(question, loadProjectDocumentation()),
    {
      structuredOutput: {
        schema: helpOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error("The help agent did not return structured output.");
  return response.object;
}

export async function runSimilarIssue(
  owner: string,
  repo: string,
  issueNumber: number,
): Promise<z.infer<typeof similarIssueOutputSchema>> {
  assertModelCredentials();
  const [issue, candidates] = await Promise.all([
    fetchIssue(owner, repo, issueNumber),
    fetchRepositoryIssues(owner, repo),
  ]);
  const response = await similarIssueAgent.generate(
    buildSimilarIssuePrompt(
      issue,
      candidates
        .filter((candidate) => candidate.number !== issueNumber)
        .map((candidate) => ({
          number: candidate.number,
          title: candidate.title,
          body: candidate.body,
          htmlUrl: candidate.htmlUrl,
        })),
    ),
    {
      structuredOutput: {
        schema: similarIssueOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error(
      "The similar issue agent did not return structured output.",
    );
  return response.object;
}

export async function publishLabels(
  context: PreparedCommandContext,
  labels: string[],
): Promise<string[]> {
  return replacePullRequestLabels(
    context.owner,
    context.repo,
    context.pullNumber,
    labels,
  );
}

export async function publishDescription(
  context: PreparedCommandContext,
  title: string,
  body: string,
): Promise<string> {
  return updatePullRequestDescription(
    context.owner,
    context.repo,
    context.pullNumber,
    body,
    title,
  );
}

export async function publishChangelog(
  context: PreparedCommandContext,
  updated: string,
): Promise<string> {
  return createOrUpdatePullRequestFile(
    context.owner,
    context.repo,
    "CHANGELOG.md",
    context.pr.headBranch,
    updated,
    "Update CHANGELOG.md",
  );
}

export async function runAsk(
  context: PreparedCommandContext,
  question: string,
  lineContext?: string,
): Promise<z.infer<typeof askOutputSchema>> {
  assertModelCredentials();
  const response = await askAgent.generate(
    buildAskPrompt(
      context.pr,
      context.diffText,
      question,
      context.context,
      lineContext,
    ),
    {
      structuredOutput: {
        schema: askOutputSchema,
        jsonPromptInjection: "auto",
      },
    },
  );
  if (!response.object)
    throw new Error("The ask agent did not return structured output.");
  return response.object;
}

export function getLineContext(
  context: PreparedCommandContext,
  filename: string,
  line: number,
): string {
  const file = context.entries.find((entry) => entry.filename === filename);
  if (!file) return `File not found in the PR: ${filename}`;
  const source = file.content ?? file.patch ?? "";
  const lines = source.split(/\r?\n/);
  const start = Math.max(0, line - 4);
  const end = Math.min(lines.length, line + 3);
  return lines
    .slice(start, end)
    .map((value, index) => `${start + index + 1}: ${value}`)
    .join("\n");
}

export async function publishReview(
  owner: string,
  repo: string,
  pullNumber: number,
  markdown: string,
): Promise<string> {
  return addIssueComment(owner, repo, pullNumber, markdown);
}

export async function publishInlineReview(
  owner: string,
  repo: string,
  pullNumber: number,
  markdown: string,
  review: ReviewOutput,
): Promise<string> {
  const event =
    review.verdict === "REQUEST_CHANGES"
      ? "REQUEST_CHANGES"
      : review.verdict === "APPROVE"
        ? "APPROVE"
        : "COMMENT";
  const comments = review.keyIssues
    .filter((issue) => issue.startLine !== null)
    .map((issue) => ({
      path: issue.relevantFile,
      line: issue.endLine ?? issue.startLine ?? 1,
      ...(issue.startLine && issue.endLine && issue.endLine !== issue.startLine
        ? { startLine: issue.startLine }
        : {}),
      body: `**${issue.issueHeader}**\n\n${issue.issueContent}`,
    }));
  try {
    return await createPullRequestReview(
      owner,
      repo,
      pullNumber,
      markdown,
      event,
      comments,
    );
  } catch (error) {
    if (
      config.prAgent.github.tryFixInvalidInlineComments &&
      event !== "COMMENT"
    ) {
      try {
        return await createPullRequestReview(
          owner,
          repo,
          pullNumber,
          markdown,
          "COMMENT",
          comments,
        );
      } catch {
        // Fall through to the configured normal-comment fallback.
      }
    }
    if (!config.prAgent.github.tryFixInvalidInlineComments) throw error;
    return addIssueComment(owner, repo, pullNumber, markdown);
  }
}

export async function publishInlineSuggestions(
  context: PreparedCommandContext,
  markdown: string,
  output: z.infer<typeof improveOutputSchema>,
): Promise<string> {
  const comments = output.suggestions
    .filter((suggestion) => suggestion.relevantLinesStart !== null)
    .map((suggestion) => ({
      path: suggestion.relevantFile,
      line: suggestion.relevantLinesEnd ?? suggestion.relevantLinesStart ?? 1,
      ...(suggestion.relevantLinesStart &&
      suggestion.relevantLinesEnd &&
      suggestion.relevantLinesEnd !== suggestion.relevantLinesStart
        ? { startLine: suggestion.relevantLinesStart }
        : {}),
      body: `**${suggestion.oneLiner}**\n\n${suggestion.suggestionContent}\n\n\`\`\`suggestion\n${suggestion.improvedCode}\n\`\`\``,
    }));
  try {
    return await createPullRequestReview(
      context.owner,
      context.repo,
      context.pullNumber,
      markdown,
      "COMMENT",
      comments,
    );
  } catch (error) {
    if (!config.prAgent.github.tryFixInvalidInlineComments) throw error;
    return addIssueComment(
      context.owner,
      context.repo,
      context.pullNumber,
      markdown,
    );
  }
}

export async function publishInlineDocs(
  context: PreparedCommandContext,
  markdown: string,
  output: z.infer<typeof documentationOutputSchema>,
): Promise<string> {
  const comments = output.suggestions.map((suggestion) => ({
    path: suggestion.relevantFile,
    line: suggestion.relevantLine,
    body: `**Suggested documentation**\n\n\`\`\`suggestion\n${suggestion.documentation}\n\`\`\``,
  }));
  try {
    return await createPullRequestReview(
      context.owner,
      context.repo,
      context.pullNumber,
      markdown,
      "COMMENT",
      comments,
    );
  } catch (error) {
    if (!config.prAgent.github.tryFixInvalidInlineComments) throw error;
    return addIssueComment(
      context.owner,
      context.repo,
      context.pullNumber,
      markdown,
    );
  }
}

export function formatReviewMarkdown(review: ReviewOutput): string {
  const issueLines =
    review.keyIssues.length === 0
      ? ["No high-confidence issues found."]
      : review.keyIssues.map((issue) => {
          const location = issue.startLine
            ? `${issue.relevantFile}:${issue.startLine}${issue.endLine && issue.endLine !== issue.startLine ? `-${issue.endLine}` : ""}`
            : issue.relevantFile;
          return `- **${issue.severity.toUpperCase()} · ${issue.issueHeader}** — \`${location}\`: ${issue.issueContent}`;
        });
  const list = (values: string[], empty: string): string =>
    values.length > 0 ? values.map((value) => `- ${value}`).join("\n") : empty;
  return `## PR Review 🔍

### Summary
${review.summary}

### Overall Assessment
**${review.verdict}** · score **${review.score}/100** · review effort **${review.estimatedEffortToReview}/5**

### Critical Issues
${issueLines.join("\n")}

### Security Concerns
${review.securityConcerns || "No security concerns identified."}

### Performance Notes
${list(review.performanceNotes, "No performance concerns identified.")}

### Suggestions
${list(review.suggestions, "No additional suggestions.")}

### Tests
Relevant tests present: **${review.relevantTests}**

### TODOs
${review.todoSections.length > 0 ? review.todoSections.map((todo) => `- \`${todo.relevantFile}:${todo.lineNumber}\` — ${todo.content}`).join("\n") : "No TODO comments found."}

### Positive Notes
${list(review.positiveNotes, "No positive notes recorded.")}

### Review Coverage
Reviewed: ${review.reviewedFiles.length} file(s). Skipped/deleted: ${review.skippedFiles.length}. Unreviewed due to budget: ${review.unreviewedFiles.length}.
`;
}

export function formatImproveMarkdown(
  output: z.infer<typeof improveOutputSchema>,
): string {
  if (output.suggestions.length === 0)
    return "## PR Improvements 💡\n\nNo high-confidence improvements found.";
  return `## PR Improvements 💡\n\n${output.suggestions
    .map((suggestion, index) => {
      const line = suggestion.relevantLinesStart
        ? `${suggestion.relevantFile}:${suggestion.relevantLinesStart}`
        : suggestion.relevantFile;
      return `### ${index + 1}. ${suggestion.oneLiner} (${suggestion.score}/10)\n\n- Location: \`${line}\`\n- Category: ${suggestion.category}\n- Suggestion: ${suggestion.suggestionContent}\n\n\`\`\`${suggestion.language}\n${suggestion.improvedCode}\n\`\`\``;
    })
    .join("\n\n")}`;
}

export function formatDescribeMarkdown(
  output: z.infer<typeof describeOutputSchema>,
): string {
  const walkthrough = output.walkthrough
    .map((item) => `- **${item.file}** (${item.changeType}): ${item.summary}`)
    .join("\n");
  return `# ${output.title}

## PR Type
${output.prType}

## Summary
${output.summary}

## Changes Walkthrough
${walkthrough || "No walkthrough returned."}

## Suggested Labels
${output.labels.join(", ") || "None"}

## Diagram
${output.diagram || "No diagram applicable."}
`;
}

export function formatAskMarkdown(
  question: string,
  output: z.infer<typeof askOutputSchema>,
): string {
  return `## Ask ❓

**Question:** ${question}

${output.answer}

${output.references.length > 0 ? `References: ${output.references.map((reference) => `\`${reference}\``).join(", ")}` : ""}`;
}

export function formatLabelsMarkdown(
  output: z.infer<typeof labelsOutputSchema>,
): string {
  return `## PR Labels 🏷️\n\n${output.labels.map((label) => `- ${label}`).join("\n") || "No labels suggested."}\n\n${output.reasoning}`;
}

export function formatChangelogMarkdown(
  output: z.infer<typeof changelogOutputSchema>,
): string {
  return `## Changelog Update 📝\n\n${output.markdown || "No changelog update suggested."}`;
}

export function formatDocsMarkdown(
  output: z.infer<typeof documentationOutputSchema>,
): string {
  if (output.suggestions.length === 0)
    return "## Inline Documentation 📚\n\nNo fully visible undocumented components found.";
  return `## Inline Documentation 📚\n\n${output.suggestions
    .map(
      (suggestion) =>
        `### ${suggestion.relevantFile}:${suggestion.relevantLine}\n\n- Placement: ${suggestion.docPlacement}\n\n\`\`\`\n${suggestion.documentation}\n\`\`\``,
    )
    .join("\n\n")}`;
}

export function formatHelpMarkdown(
  question: string,
  output: z.infer<typeof helpOutputSchema>,
): string {
  return `## PR-Agent Help ❓\n\n**Question:** ${question}\n\n${output.answer}\n\n${output.relevantSections.map((section) => `- ${section}`).join("\n")}`;
}

export function formatSimilarIssueMarkdown(
  output: z.infer<typeof similarIssueOutputSchema>,
): string {
  return `## Similar Issues 🔎\n\n${
    output.matches
      .map(
        (match) =>
          `- [#${match.number} ${match.title}](${match.htmlUrl}) (${match.score}/100) — ${match.reason}`,
      )
      .join("\n") || "No sufficiently similar issues found."
  }`;
}

export function formatConfigMarkdown(): string {
  return `## Effective PR-Agent Configuration\n\n\`\`\`json\n${JSON.stringify(config.prAgent, null, 2)}\n\`\`\``;
}

export function inferLanguage(filename: string): string {
  return languageFromPath(filename);
}
