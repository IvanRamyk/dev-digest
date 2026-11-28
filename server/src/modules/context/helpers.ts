import { resolve, sep } from 'node:path';
import type { SpecRead } from '@devdigest/shared';
import { MAX_REPO_FILE_BYTES, CONTEXT_TOKEN_BUDGET } from './constants.js';

/**
 * context module — pure helpers. No I/O.
 *
 * The path guard is the whole security surface of the reader (A05, path
 * traversal). Attachment paths are stored bare and replayed at run time, so the
 * guard runs on EVERY read, and it runs BEFORE any filesystem access (AC-5).
 */

/**
 * True when `path` is a safe, in-clone, repository-relative document path.
 *
 * Two independent checks, both must pass — mirrors `isAllowedRepoFilePath`
 * (adapters/github/octokit.ts) and adds a `resolve()` containment assertion:
 *   1. syntactic reject: `..` traversal, a leading `/` (absolute), or a `://`
 *      scheme (URL) — caught before touching the filesystem;
 *   2. containment: `resolve(cloneDir, path)` must stay under `resolve(cloneDir)`,
 *      so a path that escapes the clone via any encoding is rejected.
 */
export function isSafeContextPath(cloneDir: string, path: string): boolean {
  if (!path || path.includes('://') || path.includes('..') || path.startsWith('/')) {
    return false;
  }
  const root = resolve(cloneDir);
  const target = resolve(cloneDir, path);
  // Exact-root or under-root (with the separator so `/clone` doesn't match `/clone-x`).
  return target === root || target.startsWith(root + sep);
}

/**
 * Truncate a UTF-8 body to at most `MAX_REPO_FILE_BYTES` bytes (AC-28). Truncates
 * on a byte boundary, then trims any trailing partial multibyte codepoint the cut
 * may have split — cosmetic, since the block is untrusted data.
 */
export function truncateToBytes(body: string, maxBytes: number = MAX_REPO_FILE_BYTES): string {
  const buf = Buffer.from(body, 'utf8');
  if (buf.length <= maxBytes) return body;
  // Decode leniently: `Buffer.toString` replaces an incomplete trailing sequence
  // with U+FFFD; strip that so we don't append a replacement char.
  return buf.subarray(0, maxBytes).toString('utf8').replace(/�+$/, '');
}

/** Estimated token count: characters / 4, rounded up (AC-16). Mirrors the
 *  client's `approxTokens` (client/src/lib/domain/tokens.ts). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** One attached document paired with the content the reader returned (`null` when unreadable). */
export interface ReadDoc {
  path: string;
  /** `null` when the reader rejected the path (guard) or the read failed. */
  content: string | null;
}

/**
 * Dedupe attached documents by repository-relative path, keeping the FIRST
 * occurrence in the given order (AC-22). Order is otherwise preserved.
 */
export function dedupeByPath(docs: ReadDoc[]): ReadDoc[] {
  const seen = new Set<string>();
  const out: ReadDoc[] = [];
  for (const doc of docs) {
    if (seen.has(doc.path)) continue;
    seen.add(doc.path);
    out.push(doc);
  }
  return out;
}

/** Result of budgeting a deduped, read document set into a prompt + trace record. */
export interface BudgetResult {
  /** Truncated bodies, in order, for the `## Project context` prompt block. */
  specs: string[];
  /** One row per considered document, with its status and estimated tokens. */
  read: SpecRead[];
}

/**
 * Pure budgeting over deduped documents (AC-25..AC-30). Impure→pure→impure: the
 * reads happened upstream; this decides what survives.
 *
 *  - a document the reader could not read (`content === null`) → `status:'missing'`,
 *    excluded from `specs` (AC-27);
 *  - each readable body is truncated to `MAX_REPO_FILE_BYTES` (AC-28) and its
 *    tokens estimated from the TRUNCATED text (so the trace matches what was sent);
 *  - documents are dropped from the tail while the running readable total exceeds
 *    `CONTEXT_TOKEN_BUDGET` tokens, marking each dropped path `status:'dropped'`
 *    and excluding it from `specs` (AC-29/30);
 *  - everything that survives is `status:'read'` and its truncated body joins
 *    `specs`.
 */
export function budgetDocuments(
  docs: ReadDoc[],
  budget: number = CONTEXT_TOKEN_BUDGET,
): BudgetResult {
  const specs: string[] = [];
  const read: SpecRead[] = [];
  let total = 0;

  for (const doc of docs) {
    if (doc.content === null) {
      read.push({ path: doc.path, tokens: 0, status: 'missing' });
      continue;
    }
    const truncated = truncateToBytes(doc.content);
    const tokens = estimateTokens(truncated);
    if (total + tokens > budget) {
      read.push({ path: doc.path, tokens, status: 'dropped' });
      continue;
    }
    total += tokens;
    specs.push(truncated);
    read.push({ path: doc.path, tokens, status: 'read' });
  }

  return { specs, read };
}
