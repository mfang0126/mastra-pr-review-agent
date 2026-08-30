import { z } from "zod";

export const prIdentifierSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  pullNumber: z.number().int().positive(),
});

export const prSchema = z.object({
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  author: z.string(),
  baseBranch: z.string(),
  headBranch: z.string(),
  headSha: z.string(),
  labels: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changedFiles: z.number().int().nonnegative(),
  htmlUrl: z.string().url(),
});

export const fileSchema = z.object({
  filename: z.string(),
  previousFilename: z.string().optional(),
  status: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changes: z.number().int().nonnegative(),
  patch: z.string().optional(),
});

export const fileEntrySchema = fileSchema.extend({
  content: z.string().optional(),
  baseContent: z.string().optional(),
});

export const reviewFindingSchema = z.object({
  relevantFile: z.string(),
  issueHeader: z.string(),
  issueContent: z.string(),
  startLine: z.number().int().positive().nullable(),
  endLine: z.number().int().positive().nullable(),
  severity: z.enum(["critical", "warning", "suggestion"]),
  category: z.enum(["bug", "security", "performance", "quality", "style"]),
  confidence: z.number().min(0).max(1),
});

export const batchReviewSchema = z.object({
  findings: z.array(reviewFindingSchema),
  securityNotes: z.array(z.string()),
  performanceNotes: z.array(z.string()),
  positiveNotes: z.array(z.string()),
});

export const todoSchema = z.object({
  relevantFile: z.string(),
  lineNumber: z.number().int().positive(),
  content: z.string(),
});

export const subPrSchema = z.object({
  relevantFiles: z.array(z.string()),
  title: z.string(),
});

export const reviewOutputSchema = z.object({
  summary: z.string(),
  score: z.number().int().min(0).max(100),
  verdict: z.enum(["APPROVE", "REQUEST_CHANGES", "COMMENT"]),
  relevantTests: z.enum(["yes", "no", "unclear"]),
  estimatedEffortToReview: z.number().int().min(1).max(5),
  contributionTimeCostEstimate: z.object({
    bestCase: z.string(),
    averageCase: z.string(),
    worstCase: z.string(),
  }),
  keyIssues: z.array(reviewFindingSchema),
  securityConcerns: z.string(),
  performanceNotes: z.array(z.string()),
  suggestions: z.array(z.string()),
  positiveNotes: z.array(z.string()),
  todoSections: z.array(todoSchema),
  canBeSplit: z.array(subPrSchema),
  reviewedFiles: z.array(z.string()),
  skippedFiles: z.array(z.string()),
  unreviewedFiles: z.array(z.string()),
});

export const codeSuggestionSchema = z.object({
  relevantFile: z.string(),
  language: z.string(),
  existingCode: z.string(),
  suggestionContent: z.string(),
  improvedCode: z.string(),
  oneLiner: z.string(),
  relevantLinesStart: z.number().int().positive().nullable(),
  relevantLinesEnd: z.number().int().positive().nullable(),
  category: z.enum(["bug", "security", "performance", "quality", "style"]),
  score: z.number().int().min(0).max(10),
});

export const improveOutputSchema = z.object({
  suggestions: z.array(codeSuggestionSchema),
});

export const walkthroughSchema = z.object({
  file: z.string(),
  changeType: z.string(),
  summary: z.string(),
});

export const describeOutputSchema = z.object({
  title: z.string(),
  prType: z.enum([
    "bug fix",
    "feature",
    "enhancement",
    "refactor",
    "documentation",
    "test",
    "other",
  ]),
  summary: z.string(),
  walkthrough: z.array(walkthroughSchema),
  labels: z.array(z.string()),
  diagram: z.string(),
});

export const askOutputSchema = z.object({
  answer: z.string(),
  references: z.array(z.string()),
});

export const labelsOutputSchema = z.object({
  labels: z.array(z.string()),
  reasoning: z.string(),
});

export const changelogOutputSchema = z.object({
  markdown: z.string(),
});

export const documentationSuggestionSchema = z.object({
  relevantFile: z.string(),
  relevantLine: z.number().int().positive(),
  docPlacement: z.enum(["before", "after"]),
  documentation: z.string(),
});

export const documentationOutputSchema = z.object({
  suggestions: z.array(documentationSuggestionSchema),
});

export const helpOutputSchema = z.object({
  answer: z.string(),
  relevantSections: z.array(z.string()),
});

export const issueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  labels: z.array(z.string()),
  htmlUrl: z.string().url(),
});

export const similarIssueOutputSchema = z.object({
  matches: z.array(
    z.object({
      number: z.number().int().positive(),
      title: z.string(),
      htmlUrl: z.string().url(),
      reason: z.string(),
      score: z.number().int().min(0).max(100),
    }),
  ),
});

export type PR = z.infer<typeof prSchema>;
export type FileChange = z.infer<typeof fileSchema>;
export type FileEntry = z.infer<typeof fileEntrySchema>;
export type ReviewFinding = z.infer<typeof reviewFindingSchema>;
export type ReviewOutput = z.infer<typeof reviewOutputSchema>;
export type CodeSuggestion = z.infer<typeof codeSuggestionSchema>;
export type DocumentationSuggestion = z.infer<
  typeof documentationSuggestionSchema
>;
export type Issue = z.infer<typeof issueSchema>;
