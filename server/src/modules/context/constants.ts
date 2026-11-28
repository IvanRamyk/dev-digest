/**
 * context module — literals.
 */

/**
 * Max bytes of a single project-context document pulled into the prompt. Mirrors
 * the value the octokit adapter uses for plan/spec fetches (`MAX_REPO_FILE_BYTES`
 * in adapters/github/octokit.ts) — a document over this is truncated (AC-28), not
 * rejected. Kept as a written mirror rather than a cross-adapter import.
 */
export const MAX_REPO_FILE_BYTES = 64_000;

/** Per-run project-context token budget. Documents past it are dropped (AC-29). */
export const CONTEXT_TOKEN_BUDGET = 20_000;

/** Markdown file extension the reader lists (case-insensitive). */
export const MARKDOWN_EXT = '.md';
