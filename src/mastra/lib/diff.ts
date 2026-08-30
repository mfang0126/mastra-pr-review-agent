import { config } from "./config";
import type { FileChange, FileEntry } from "./schemas";
import { countTokens as countModelTokens } from "./token";

export const SKIP_PATTERNS = [
  /(^|\/)(node_modules|dist|build|coverage)\//i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb)$/i,
  /\.(min\.(js|css)|map|generated\.[^/]+)$/i,
  /\.(png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|mp4|webm|mp3|pdf)$/i,
  /(^|\/)(__snapshots__)\//i,
];

export const MIN_DELETION_ONLY_LINES = 50;
export const OUTPUT_BUFFER_TOKENS = 1500;

export function countTokens(value: string): number {
  return countModelTokens(value);
}

export function languageFromPath(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  const languages: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript React",
    js: "JavaScript",
    jsx: "JavaScript React",
    py: "Python",
    go: "Go",
    rs: "Rust",
    java: "Java",
    kt: "Kotlin",
    rb: "Ruby",
    php: "PHP",
    cs: "C#",
    sql: "SQL",
    sh: "Shell",
    yml: "YAML",
    yaml: "YAML",
    json: "JSON",
    md: "Markdown",
    css: "CSS",
    scss: "SCSS",
    html: "HTML",
  };
  return languages[extension] ?? "Other";
}

function hunkStartLine(hunkHeader: string): number {
  const match = hunkHeader.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
  return match ? Number(match[1]) : 1;
}

function parseHunkHeader(header: string): {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  suffix: string;
} | null {
  const match = header.match(
    /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/,
  );
  if (!match) return null;
  return {
    oldStart: Number(match[1]),
    oldCount: Number(match[2] ?? 1),
    newStart: Number(match[3]),
    newCount: Number(match[4] ?? 1),
    suffix: match[5] ?? "",
  };
}

export function extendPatchWithContext(
  patch: string,
  baseContent: string | undefined,
  headContent: string | undefined,
  before = config.patchExtraLinesBefore,
  after = config.patchExtraLinesAfter,
  filename = "",
): string {
  if (
    !patch ||
    (!baseContent && !headContent) ||
    config.patchExtensionSkipTypes.some((extension) =>
      filename.toLowerCase().endsWith(extension),
    )
  ) {
    return patch;
  }

  const oldLines = (baseContent ?? "").split(/\r?\n/);
  const newLines = (headContent ?? "").split(/\r?\n/);
  const lines = patch.split(/\r?\n/);
  const output: string[] = [];
  let hunk: { header: string; body: string[] } | null = null;

  const flush = (): void => {
    if (!hunk) return;
    const parsed = parseHunkHeader(hunk.header);
    if (!parsed || (!oldLines.length && !newLines.length)) {
      output.push(hunk.header, ...hunk.body);
      hunk = null;
      return;
    }
    const beforeCount = Math.min(
      Math.max(0, before),
      Math.max(0, parsed.newStart - 1),
      Math.max(0, parsed.oldStart - 1),
    );
    const afterCount = Math.max(0, after);
    const oldBefore = oldLines.slice(
      Math.max(0, parsed.oldStart - 1 - beforeCount),
      parsed.oldStart - 1,
    );
    const newBefore = newLines.slice(
      Math.max(0, parsed.newStart - 1 - beforeCount),
      parsed.newStart - 1,
    );
    const oldAfter = oldLines.slice(
      parsed.oldStart - 1 + parsed.oldCount,
      parsed.oldStart - 1 + parsed.oldCount + afterCount,
    );
    const newAfter = newLines.slice(
      parsed.newStart - 1 + parsed.newCount,
      parsed.newStart - 1 + parsed.newCount + afterCount,
    );
    const matchingBefore =
      oldBefore.length === newBefore.length &&
      oldBefore.every((line, index) => line === newBefore[index]);
    const matchingAfter =
      oldAfter.length === newAfter.length &&
      oldAfter.every((line, index) => line === newAfter[index]);
    const safeBefore = matchingBefore ? oldBefore : [];
    const safeAfter = matchingAfter ? oldAfter : [];
    const oldStart = parsed.oldStart - safeBefore.length;
    const newStart = parsed.newStart - safeBefore.length;
    const oldCount = parsed.oldCount + safeBefore.length + safeAfter.length;
    const newCount = parsed.newCount + safeBefore.length + safeAfter.length;
    const suffix = parsed.suffix ? ` ${parsed.suffix}` : "";
    output.push(
      `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@${suffix}`,
      ...safeBefore.map((line) => ` ${line}`),
      ...hunk.body,
      ...safeAfter.map((line) => ` ${line}`),
    );
    hunk = null;
  };

  for (const line of lines) {
    if (line.startsWith("@@ ")) {
      flush();
      hunk = { header: line, body: [] };
    } else if (hunk) {
      hunk.body.push(line);
    } else {
      output.push(line);
    }
  }
  flush();
  return output.join("\n");
}

export function toStructuredHunks(
  patch: string,
  filename: string,
  status = "modified",
): string {
  if (status === "deleted") return `\n\n## File '${filename}' was deleted\n`;
  const lines = patch.split(/\r?\n/);
  const output = [`\n\n## File: '${filename}'`];
  let newLine = 1;
  let oldLine = 1;
  let inHunk = false;
  let newHunk: string[] = [];
  let oldHunk: string[] = [];

  const flush = (): void => {
    if (!inHunk) return;
    output.push("__new hunk__", ...newHunk);
    if (oldHunk.length > 0) output.push("__old hunk__", ...oldHunk);
    newHunk = [];
    oldHunk = [];
  };

  for (const line of lines) {
    const parsed = line.startsWith("@@ ") ? parseHunkHeader(line) : null;
    if (parsed) {
      flush();
      inHunk = true;
      newLine = parsed.newStart;
      oldLine = parsed.oldStart;
      output.push(`\n${line}`);
      continue;
    }
    if (
      !inHunk ||
      line.startsWith("diff ") ||
      line.startsWith("---") ||
      line.startsWith("+++")
    ) {
      continue;
    }
    if (line.startsWith("+")) {
      newHunk.push(`${newLine} +${line.slice(1)}`);
      newLine += 1;
    } else if (line.startsWith("-")) {
      oldHunk.push(`${oldLine} -${line.slice(1)}`);
      oldLine += 1;
    } else if (line.startsWith(" ")) {
      newHunk.push(`${newLine}  ${line.slice(1)}`);
      oldHunk.push(`  ${line.slice(1)}`);
      newLine += 1;
      oldLine += 1;
    }
  }
  flush();
  return output.join("\n");
}

export function addLineNumbersToPatch(patch: string): string {
  const lines = patch.split("\n");
  let newLine = 1;
  const output: string[] = [];

  for (const line of lines) {
    if (line.startsWith("@@ ")) {
      newLine = hunkStartLine(line);
      output.push(line);
      continue;
    }
    if (
      line.startsWith("+++") ||
      line.startsWith("---") ||
      line.startsWith("diff ")
    ) {
      output.push(line);
      continue;
    }
    if (line.startsWith("+")) {
      output.push(`${newLine} +${line.slice(1)}`);
      newLine += 1;
    } else if (line.startsWith(" ")) {
      output.push(`${newLine}  ${line.slice(1)}`);
      newLine += 1;
    } else if (line.startsWith("-")) {
      output.push(`     -${line.slice(1)}`);
    } else {
      output.push(line);
    }
  }
  return output.join("\n");
}

export function removeDeletionOnlyHunks(patch: string): {
  patch: string;
  removed: boolean;
} {
  const lines = patch.split("\n");
  const hunkIndexes = lines.reduce<number[]>((indexes, line, index) => {
    if (line.startsWith("@@ ")) indexes.push(index);
    return indexes;
  }, []);
  if (hunkIndexes.length === 0) return { patch, removed: false };

  const kept: string[] = [];
  let removed = false;
  for (let i = 0; i < hunkIndexes.length; i += 1) {
    const start = hunkIndexes[i];
    const end = hunkIndexes[i + 1] ?? lines.length;
    const hunk = lines.slice(start, end);
    const hasAddedLine = hunk.some(
      (line) => line.startsWith("+") && !line.startsWith("+++"),
    );
    if (hasAddedLine) kept.push(...hunk);
    else removed = true;
  }

  const prefix = lines.slice(0, hunkIndexes[0]);
  return { patch: [...prefix, ...kept].join("\n").trim(), removed };
}

export interface CompressionOptions {
  maxTokens?: number;
  maxFilesPerBatch?: number;
  includeFullContent?: boolean;
  maxBatches?: number;
  structured?: boolean;
  languagePriorities?: Record<string, number>;
}

export interface CompressedBatch {
  index: number;
  files: FileEntry[];
  diffText: string;
  tokenCount: number;
  truncatedFiles: string[];
}

export interface CompressionResult {
  batches: CompressedBatch[];
  skippedFiles: string[];
  deletedFiles: string[];
  unreviewedFiles: string[];
}

function fileSection(
  file: FileEntry,
  includeFullContent: boolean,
  structured: boolean,
): string {
  const language = languageFromPath(file.filename).toLowerCase();
  const patch = file.patch
    ? structured
      ? toStructuredHunks(file.patch, file.filename, file.status)
      : addLineNumbersToPatch(file.patch)
    : "(GitHub did not return a patch for this file.)";
  let section = `## File: ${file.filename} (${file.status}, +${file.additions}/-${file.deletions})\n\n`;
  section += `### Diff\n\n\`\`\`diff\n${patch}\n\`\`\`\n`;
  if (includeFullContent && file.content) {
    section += `\n### Head file context\n\n\`\`\`${language}\n${file.content}\n\`\`\`\n`;
  }
  return section;
}

function sortForReview(
  files: FileEntry[],
  languagePriorities: Record<string, number> = {},
): FileEntry[] {
  const priorityFor = (filename: string): number => {
    const language = languageFromPath(filename).toLowerCase();
    return Math.max(
      0,
      ...Object.entries(languagePriorities)
        .filter(([name]) => {
          const normalized = name.toLowerCase();
          return (
            normalized === language ||
            language.startsWith(`${normalized} `) ||
            normalized.startsWith(`${language} `)
          );
        })
        .map(([, value]) => value),
    );
  };
  const languageCounts = new Map<string, number>();
  for (const file of files) {
    const language = languageFromPath(file.filename);
    languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);
  }
  return [...files].sort((a, b) => {
    const priorityOrder = priorityFor(b.filename) - priorityFor(a.filename);
    if (priorityOrder !== 0) return priorityOrder;
    const languageOrder =
      (languageCounts.get(languageFromPath(b.filename)) ?? 0) -
      (languageCounts.get(languageFromPath(a.filename)) ?? 0);
    if (languageOrder !== 0) return languageOrder;
    return countTokens(b.patch ?? "") - countTokens(a.patch ?? "");
  });
}

export function compressFiles(
  files: FileChange[],
  options: CompressionOptions = {},
): CompressionResult {
  const maxTokens = options.maxTokens ?? config.maxBatchTokens;
  const maxFilesPerBatch = options.maxFilesPerBatch ?? config.maxBatchFiles;
  const includeFullContent = options.includeFullContent ?? true;
  const maxBatches = options.maxBatches ?? 16;
  const structured = options.structured ?? true;
  const skippedFiles: string[] = [];
  const deletedFiles: string[] = [];
  const reviewable: FileEntry[] = [];

  for (const file of files) {
    if (SKIP_PATTERNS.some((pattern) => pattern.test(file.filename))) {
      skippedFiles.push(file.filename);
      continue;
    }
    if (file.status === "deleted") {
      deletedFiles.push(file.filename);
      continue;
    }
    if (file.additions === 0 && file.deletions < MIN_DELETION_ONLY_LINES) {
      skippedFiles.push(file.filename);
      continue;
    }
    if (!file.patch) {
      skippedFiles.push(file.filename);
      continue;
    }
    const withoutDeletionOnly = removeDeletionOnlyHunks(file.patch);
    if (!withoutDeletionOnly.patch) {
      deletedFiles.push(file.filename);
      continue;
    }
    reviewable.push({ ...file, patch: withoutDeletionOnly.patch });
  }

  const batches: CompressedBatch[] = [];
  const ordered = sortForReview(reviewable, options.languagePriorities);
  let batchFiles: FileEntry[] = [];
  let batchSections: string[] = [];
  let batchTokens = 0;
  let truncatedFiles: string[] = [];

  const flush = (): void => {
    if (batchFiles.length === 0) return;
    batches.push({
      index: batches.length + 1,
      files: batchFiles,
      diffText: batchSections.join("\n---\n\n"),
      tokenCount: batchTokens,
      truncatedFiles,
    });
    batchFiles = [];
    batchSections = [];
    batchTokens = 0;
    truncatedFiles = [];
  };

  for (const file of ordered) {
    let candidate = file;
    let section = fileSection(candidate, includeFullContent, structured);
    let tokens = countTokens(section);
    if (tokens > maxTokens - OUTPUT_BUFFER_TOKENS && includeFullContent) {
      candidate = { ...file, content: undefined };
      section = fileSection(candidate, false, structured);
      tokens = countTokens(section);
    }
    if (tokens > maxTokens - OUTPUT_BUFFER_TOKENS) {
      const maxChars = Math.max(1000, (maxTokens - OUTPUT_BUFFER_TOKENS) * 4);
      candidate = {
        ...candidate,
        patch:
          (candidate.patch ?? "").slice(0, maxChars) + "\n[patch truncated]",
      };
      section = fileSection(candidate, false, structured);
      tokens = countTokens(section);
    }

    const wouldOverflow =
      batchFiles.length > 0 &&
      (batchTokens + tokens > maxTokens - OUTPUT_BUFFER_TOKENS ||
        batchFiles.length >= maxFilesPerBatch);
    if (wouldOverflow) flush();
    if (
      tokens < countTokens(fileSection(file, false, structured)) &&
      !truncatedFiles.includes(file.filename)
    ) {
      truncatedFiles.push(file.filename);
    }
    batchFiles.push(candidate);
    batchSections.push(section);
    batchTokens += tokens;
    if (batches.length >= maxBatches) break;
  }
  flush();

  const reviewedFiles = new Set(
    batches.flatMap((batch) => batch.files.map((file) => file.filename)),
  );
  const unreviewedFiles = ordered
    .map((file) => file.filename)
    .filter((file) => !reviewedFiles.has(file));
  return { batches, skippedFiles, deletedFiles, unreviewedFiles };
}

export function collectTodos(
  entries: FileEntry[],
): Array<{ relevantFile: string; lineNumber: number; content: string }> {
  const todos: Array<{
    relevantFile: string;
    lineNumber: number;
    content: string;
  }> = [];
  for (const file of entries) {
    const source = file.content ?? file.patch ?? "";
    source.split(/\r?\n/).forEach((line, index) => {
      const match = line.match(/\bTODO\b[:\-]?\s*(.*)/i);
      if (match)
        todos.push({
          relevantFile: file.filename,
          lineNumber: index + 1,
          content: match[1].trim() || line.trim(),
        });
    });
  }
  return todos;
}
