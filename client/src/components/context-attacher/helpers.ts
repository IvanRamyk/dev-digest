import type { SpecFile } from "@/lib/types";

/** Estimate a document's token count from its byte size: ceil(size/4), matching
 *  AC-16 (chars/4, rounded up). The list endpoint returns byte `size`, not char
 *  count; bytes ≈ chars for the mostly-ASCII markdown here, and the server
 *  computes the identical figure from `chars/4` after reading, so the number a
 *  user sees here matches the one the run trace records (§7 risk 2). A document
 *  with no known size contributes 0. */
export function estimateTokens(size: number | null | undefined): number {
  if (size == null) return 0;
  return Math.ceil(size / 4);
}

/** Sum of the estimated token counts of the attached documents (AC-17).
 *  Derived from already-loaded sizes — never a fetch (AC-18). */
export function totalTokens(attached: string[], byPath: Map<string, SpecFile>): number {
  return attached.reduce((sum, path) => sum + estimateTokens(byPath.get(path)?.size), 0);
}

/** The documents whose repository-relative path contains `query` (AC-14).
 *  Derived per render from the typed text — the filter is never stored. Empty
 *  query returns every document. */
export function filterByPath(docs: SpecFile[], query: string): SpecFile[] {
  const q = query.trim().toLowerCase();
  if (!q) return docs;
  return docs.filter((d) => d.path.toLowerCase().includes(q));
}

/** Move the path at index `from` to index `to`, preserving every other order.
 *  Order IS the persisted array order (AC-12). Out-of-range moves are no-ops. */
export function reorder(paths: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || from >= paths.length || to < 0 || to >= paths.length) return paths;
  const next = paths.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** Toggle a document's membership in the attached set — append at the end, or
 *  remove (dropping its position). */
export function toggleAttached(attached: string[], path: string): string[] {
  return attached.includes(path)
    ? attached.filter((p) => p !== path)
    : [...attached, path];
}

/** The search root a document was found under — its top-level directory
 *  (e.g. `specs/foo/bar.md` → `specs`). A path with no separator returns "". */
export function searchRoot(path: string): string {
  const slash = path.indexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}
