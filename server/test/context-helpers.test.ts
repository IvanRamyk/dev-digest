import { describe, it, expect } from 'vitest';
import {
  isSafeContextPath,
  truncateToBytes,
  estimateTokens,
  dedupeByPath,
  budgetDocuments,
  type ReadDoc,
} from '../src/modules/context/helpers.js';
import { MAX_REPO_FILE_BYTES, CONTEXT_TOKEN_BUDGET } from '../src/modules/context/constants.js';

const CLONE = '/tmp/clones/owner/repo';

/**
 * Steps 5 & 6 — pure helpers. The guard (AC-5), dedupe (AC-22), truncation
 * (AC-28), token estimate (AC-16), and tail-drop budgeting (AC-25..AC-30).
 */
describe('isSafeContextPath (path guard — AC-5)', () => {
  it('accepts plain in-clone repo-relative paths', () => {
    expect(isSafeContextPath(CLONE, 'specs/a.md')).toBe(true);
    expect(isSafeContextPath(CLONE, 'docs/nested/deep/b.md')).toBe(true);
    expect(isSafeContextPath(CLONE, './specs/a.md')).toBe(true);
  });

  it('rejects the three schemes: `..`, leading `/`, and `://`', () => {
    expect(isSafeContextPath(CLONE, '../etc/passwd')).toBe(false);
    expect(isSafeContextPath(CLONE, 'specs/../../etc/passwd')).toBe(false);
    expect(isSafeContextPath(CLONE, '/etc/passwd')).toBe(false);
    expect(isSafeContextPath(CLONE, 'file:///etc/passwd')).toBe(false);
    expect(isSafeContextPath(CLONE, 'https://evil.example/x')).toBe(false);
  });

  it('rejects a path that resolves outside the clone even without a literal `..`', () => {
    // Empty path resolves to the clone dir itself — not a document.
    expect(isSafeContextPath(CLONE, '')).toBe(false);
    // A sibling clone dir must not match via a shared prefix.
    expect(isSafeContextPath('/tmp/clones/owner/repo', '../repo-evil/x.md')).toBe(false);
  });
});

describe('truncateToBytes (AC-28)', () => {
  it('leaves a body at or under the limit untouched', () => {
    expect(truncateToBytes('hello', 64_000)).toBe('hello');
  });

  it('truncates a body over 64,000 bytes to 64,000 bytes', () => {
    const big = 'a'.repeat(100_000);
    const out = truncateToBytes(big);
    expect(Buffer.byteLength(out, 'utf8')).toBe(MAX_REPO_FILE_BYTES);
  });

  it('does not leave a replacement char when the cut splits a multibyte codepoint', () => {
    // '€' is 3 bytes; a 100-char run cut at an odd byte would split one.
    const body = '€'.repeat(30_000); // 90,000 bytes
    const out = truncateToBytes(body);
    expect(Buffer.byteLength(out, 'utf8')).toBeLessThanOrEqual(MAX_REPO_FILE_BYTES);
    expect(out).not.toMatch(/�/);
  });
});

describe('estimateTokens (AC-16)', () => {
  it('is characters / 4 rounded up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('a')).toBe(1);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });
});

describe('dedupeByPath (AC-22)', () => {
  it('keeps the first occurrence of each path, preserving order', () => {
    const docs: ReadDoc[] = [
      { path: 'a.md', content: 'first' },
      { path: 'b.md', content: 'b' },
      { path: 'a.md', content: 'second' },
    ];
    const out = dedupeByPath(docs);
    expect(out.map((d) => d.path)).toEqual(['a.md', 'b.md']);
    expect(out[0]!.content).toBe('first');
  });
});

describe('budgetDocuments (AC-25/27/29/30)', () => {
  it('empty input → empty output (AC-25)', () => {
    expect(budgetDocuments([])).toEqual({ specs: [], read: [] });
  });

  it('records a null-content document as missing and excludes it from specs (AC-27)', () => {
    const out = budgetDocuments([{ path: 'gone.md', content: null }]);
    expect(out.specs).toEqual([]);
    expect(out.read).toEqual([{ path: 'gone.md', tokens: 0, status: 'missing' }]);
  });

  it('reads within budget: every readable body joins specs as status:read', () => {
    const out = budgetDocuments([
      { path: 'a.md', content: 'abcd' }, // 1 token
      { path: 'b.md', content: 'efgh' }, // 1 token
    ]);
    expect(out.specs).toEqual(['abcd', 'efgh']);
    expect(out.read.map((r) => r.status)).toEqual(['read', 'read']);
    expect(out.read.map((r) => r.tokens)).toEqual([1, 1]);
  });

  it('drops from the tail while the running total exceeds the budget (AC-29/30)', () => {
    // Each doc is ~half the budget in tokens; the third overflows and is dropped.
    const half = 'a'.repeat(CONTEXT_TOKEN_BUDGET * 2); // CONTEXT_TOKEN_BUDGET/2 tokens
    const out = budgetDocuments([
      { path: 'one.md', content: half },
      { path: 'two.md', content: half },
      { path: 'three.md', content: half },
    ]);
    expect(out.specs).toHaveLength(2);
    expect(out.read.map((r) => r.status)).toEqual(['read', 'read', 'dropped']);
    // The dropped row still carries its estimated token count (AC-30/31).
    expect(out.read[2]!.tokens).toBeGreaterThan(0);
  });

  it('truncates an over-64kB body before estimating and placing it (AC-28)', () => {
    const big = 'a'.repeat(100_000);
    const out = budgetDocuments([{ path: 'big.md', content: big }]);
    expect(Buffer.byteLength(out.specs[0]!, 'utf8')).toBe(MAX_REPO_FILE_BYTES);
    // tokens estimated from the truncated text, not the original 100k chars.
    expect(out.read[0]!.tokens).toBe(estimateTokens(truncateToBytes(big)));
  });
});
