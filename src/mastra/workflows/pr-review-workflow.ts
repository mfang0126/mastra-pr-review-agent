import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { config } from "../lib/config";
import {
  compressFiles,
  collectTodos,
  extendPatchWithContext,
} from "../lib/diff";
import {
  buildAggregatePrompt,
  buildBatchReviewPrompt,
  buildReflectionPrompt,
  reviewDepth,
} from "../lib/prompts";
import { composeReviewContext } from "../lib/skills";
import {
  batchReviewSchema,
  fileEntrySchema,
  fileSchema,
  prIdentifierSchema,
  prSchema,
  reviewFindingSchema,
  reviewOutputSchema,
  type FileEntry,
  type ReviewFinding,
} from "../lib/schemas";
import {
  fetchAllPRFiles,
  fetchFileContent,
  fetchPullRequest,
  fetchRepositoryLanguages,
  fetchRepositoryContext,
} from "../lib/github";

const prContextSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  pullNumber: z.number().int().positive(),
  pr: prSchema,
  files: z.array(fileSchema),
  repositoryContext: z.string(),
  languagePriorities: z.record(z.string(), z.number()),
});

const compressedBatchSchema = z.object({
  index: z.number().int().positive(),
  files: z.array(fileEntrySchema),
  diffText: z.string(),
  tokenCount: z.number().int().nonnegative(),
  truncatedFiles: z.array(z.string()),
});

const preparedReviewSchema = prContextSchema.extend({
  context: z.string(),
  batches: z.array(compressedBatchSchema),
  skippedFiles: z.array(z.string()),
  deletedFiles: z.array(z.string()),
  unreviewedFiles: z.array(z.string()),
  todos: z.array(
    z.object({
      relevantFile: z.string(),
      lineNumber: z.number().int().positive(),
      content: z.string(),
    }),
  ),
});

const batchReviewRecordSchema = z.object({
  batchIndex: z.number().int().positive(),
  review: batchReviewSchema,
});

const reviewedSchema = preparedReviewSchema.extend({
  batchReviews: z.array(batchReviewRecordSchema),
});

const reflectedSchema = reviewedSchema.extend({
  reflectedFindings: z.array(reviewFindingSchema),
});

const fetchPRContext = createStep({
  id: "fetch-pr-context",
  description:
    "Fetch PR metadata, changed files, and repository-level review context.",
  inputSchema: prIdentifierSchema,
  outputSchema: prContextSchema,
  execute: async ({ inputData }) => {
    const [pr, files, languagePriorities] = await Promise.all([
      fetchPullRequest(inputData.owner, inputData.repo, inputData.pullNumber),
      fetchAllPRFiles(inputData.owner, inputData.repo, inputData.pullNumber),
      fetchRepositoryLanguages(inputData.owner, inputData.repo),
    ]);
    const repositoryContext = await fetchRepositoryContext(
      inputData.owner,
      inputData.repo,
      pr.headSha,
    );
    return { ...inputData, pr, files, repositoryContext, languagePriorities };
  },
});

const prepareReview = createStep({
  id: "prepare-review",
  description:
    "Load optional head-file context and apply PR-Agent-style token-aware diff compression.",
  inputSchema: prContextSchema,
  outputSchema: preparedReviewSchema,
  execute: async ({ inputData }) => {
    const shouldFetchContent = inputData.files.length <= 20;
    const entries: FileEntry[] = await Promise.all(
      inputData.files.map(async (file) => {
        if (!shouldFetchContent || !file.patch) return file;
        const [content, baseContent] = await Promise.all([
          fetchFileContent(
            inputData.owner,
            inputData.repo,
            file.filename,
            inputData.pr.headSha,
          ),
          fetchFileContent(
            inputData.owner,
            inputData.repo,
            file.filename,
            inputData.pr.baseBranch,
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
      includeFullContent: shouldFetchContent,
      languagePriorities: inputData.languagePriorities,
    });
    const context = composeReviewContext(inputData.repositoryContext);
    const reviewEntries = compressed.batches.flatMap((batch) => batch.files);
    return {
      ...inputData,
      context,
      batches: compressed.batches,
      skippedFiles: compressed.skippedFiles,
      deletedFiles: compressed.deletedFiles,
      unreviewedFiles: compressed.unreviewedFiles,
      todos: collectTodos(reviewEntries),
    };
  },
});

const reviewBatches = createStep({
  id: "review-batches",
  description: "Review every compressed batch with structured output.",
  inputSchema: preparedReviewSchema,
  outputSchema: reviewedSchema,
  execute: async ({ inputData, mastra }) => {
    const agent = mastra.getAgentById("workflow-review-agent");
    const batchReviews: Array<{
      batchIndex: number;
      review: z.infer<typeof batchReviewSchema>;
    }> = [];
    for (const batch of inputData.batches) {
      const response = await agent.generate(
        buildBatchReviewPrompt(
          inputData.pr,
          {
            diffText: batch.diffText,
            index: batch.index,
            total: inputData.batches.length,
          },
          inputData.context,
          reviewDepth(inputData.files.length),
        ),
        {
          structuredOutput: {
            schema: batchReviewSchema,
            jsonPromptInjection: "auto",
          },
        },
      );
      batchReviews.push({
        batchIndex: batch.index,
        review: response.object ?? {
          findings: [],
          securityNotes: [],
          performanceNotes: [],
          positiveNotes: [],
        },
      });
    }
    return { ...inputData, batchReviews };
  },
});

const reflectFindings = createStep({
  id: "reflect-findings",
  description:
    "Run a second-pass self-reflection to remove false positives and duplicates.",
  inputSchema: reviewedSchema,
  outputSchema: reflectedSchema,
  execute: async ({ inputData, mastra }) => {
    const candidates = inputData.batchReviews.flatMap(
      (batch) => batch.review.findings,
    );
    if (candidates.length === 0) return { ...inputData, reflectedFindings: [] };
    const agent = mastra.getAgentById("workflow-review-agent");
    const reflectionSchema = z.object({
      findings: z.array(reviewFindingSchema),
    });
    const response = await agent.generate(
      buildReflectionPrompt(inputData.pr, candidates, inputData.context),
      {
        structuredOutput: {
          schema: reflectionSchema,
          jsonPromptInjection: "auto",
        },
      },
    );
    return {
      ...inputData,
      reflectedFindings: response.object?.findings ?? candidates,
    };
  },
});

function fallbackReview(
  inputData: z.infer<typeof reflectedSchema>,
): z.infer<typeof reviewOutputSchema> {
  const keyIssues = inputData.reflectedFindings.slice(0, config.maxFindings);
  const hasCritical = keyIssues.some(
    (finding) => finding.severity === "critical",
  );
  return {
    summary: `Reviewed ${inputData.pr.changedFiles} changed file(s); ${keyIssues.length} actionable issue(s) remained after reflection.`,
    score: hasCritical ? 45 : keyIssues.length > 0 ? 72 : 90,
    verdict: hasCritical
      ? "REQUEST_CHANGES"
      : keyIssues.length > 0
        ? "COMMENT"
        : "APPROVE",
    relevantTests: "unclear",
    estimatedEffortToReview:
      inputData.files.length > 20 ? 5 : inputData.files.length > 6 ? 3 : 1,
    contributionTimeCostEstimate: {
      bestCase: "1h",
      averageCase: "4h",
      worstCase: "1d",
    },
    keyIssues,
    securityConcerns: "No structured security summary was returned.",
    performanceNotes: [],
    suggestions: [],
    positiveNotes: [],
    todoSections: inputData.todos,
    canBeSplit: [],
    reviewedFiles: [
      ...new Set(
        inputData.batches.flatMap((batch) =>
          batch.files.map((file) => file.filename),
        ),
      ),
    ],
    skippedFiles: [...inputData.skippedFiles, ...inputData.deletedFiles],
    unreviewedFiles: inputData.unreviewedFiles,
  };
}

const aggregateReview = createStep({
  id: "aggregate-review",
  description:
    "Aggregate reflected findings into a complete PR-Agent-style review.",
  inputSchema: reflectedSchema,
  outputSchema: reviewOutputSchema,
  execute: async ({ inputData, mastra }) => {
    const reviewedFiles = [
      ...new Set(
        inputData.batches.flatMap((batch) =>
          batch.files.map((file) => file.filename),
        ),
      ),
    ];
    const notes = {
      security: inputData.batchReviews.flatMap(
        (batch) => batch.review.securityNotes,
      ),
      performance: inputData.batchReviews.flatMap(
        (batch) => batch.review.performanceNotes,
      ),
      positive: inputData.batchReviews.flatMap(
        (batch) => batch.review.positiveNotes,
      ),
    };
    const agent = mastra.getAgentById("workflow-review-agent");
    const response = await agent.generate(
      buildAggregatePrompt(
        inputData.pr,
        inputData.reflectedFindings,
        notes,
        {
          reviewed: reviewedFiles,
          skipped: inputData.skippedFiles,
          deleted: inputData.deletedFiles,
          unreviewed: inputData.unreviewedFiles,
        },
        inputData.context,
      ),
      {
        structuredOutput: {
          schema: reviewOutputSchema,
          jsonPromptInjection: "auto",
        },
      },
    );
    const result = response.object ?? fallbackReview(inputData);
    const deterministicTodos =
      inputData.todos.length > 0 ? inputData.todos : result.todoSections;
    return reviewOutputSchema.parse({
      ...result,
      keyIssues: result.keyIssues.slice(0, config.maxFindings),
      todoSections: deterministicTodos,
      reviewedFiles,
      skippedFiles: [
        ...new Set([
          ...result.skippedFiles,
          ...inputData.skippedFiles,
          ...inputData.deletedFiles,
        ]),
      ],
      unreviewedFiles: inputData.unreviewedFiles,
    });
  },
});

export const prReviewWorkflow = createWorkflow({
  id: "pr-review-workflow",
  description:
    "Fetch → compress → review all batches → self-reflect → aggregate a complete PR review.",
  inputSchema: prIdentifierSchema,
  outputSchema: reviewOutputSchema,
})
  .then(fetchPRContext)
  .then(prepareReview)
  .then(reviewBatches)
  .then(reflectFindings)
  .then(aggregateReview)
  .commit();

export type PRReviewWorkflowOutput = z.infer<typeof reviewOutputSchema>;
export type PRReviewCandidate = ReviewFinding;
