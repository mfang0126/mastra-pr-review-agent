import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function collectMarkdownFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...collectMarkdownFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".md")) result.push(path);
  }
  return result.sort();
}

export function loadSkillsContext(
  basePath = join(process.cwd(), "workspace", "skills"),
): string {
  return collectMarkdownFiles(basePath)
    .map(
      (path) =>
        `### ${path.slice(basePath.length + 1)}\n${readFileSync(path, "utf8")}`,
    )
    .join("\n\n");
}

export function composeReviewContext(repositoryContext: string): string {
  const skillsContext = loadSkillsContext();
  return [
    skillsContext,
    repositoryContext
      ? `### Repository-provided context\n${repositoryContext}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function loadProjectDocumentation(basePath = process.cwd()): string {
  const files = ["README.md", "AGENTS.md", "STATUS.md", "CODEBASE-ANALYSIS.md"];
  return files
    .map((name) => {
      const path = join(basePath, name);
      if (!existsSync(path)) return "";
      return `### ${name}\n${readFileSync(path, "utf8")}`;
    })
    .filter(Boolean)
    .join("\n\n");
}
