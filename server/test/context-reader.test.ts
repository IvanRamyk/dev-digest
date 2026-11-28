import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsContextReader } from '../src/adapters/context/index.js';
import type { RepoRef } from '@devdigest/shared';

/**
 * Step 5 — FsContextReader over a real (temp) clone. No DB, no Docker: the reader
 * is pure filesystem, so a temp dir IS the "seeded clone fixture". Covers the
 * recursive `.md`-only walk with size+mtime (AC-1/AC-3), no clone → [] (AC-4),
 * the path guard on read (AC-5), and the perf NFR (listing reads NO file content).
 */
const REPO: RepoRef = { owner: 'owner', name: 'repo' };

describe('FsContextReader', () => {
  let cloneRoot: string;
  let cloneDir: string;
  const clonePathFor = (_repo: RepoRef) => cloneDir;

  beforeAll(async () => {
    cloneRoot = await mkdtemp(join(tmpdir(), 'ctx-reader-'));
    cloneDir = join(cloneRoot, 'owner', 'repo');
    await mkdir(join(cloneDir, 'specs'), { recursive: true });
    await mkdir(join(cloneDir, 'docs', 'nested'), { recursive: true });
    await mkdir(join(cloneDir, 'src'), { recursive: true });
    await writeFile(join(cloneDir, 'specs', 'a.md'), '# Spec A\nbody');
    await writeFile(join(cloneDir, 'docs', 'b.md'), '# Doc B');
    await writeFile(join(cloneDir, 'docs', 'nested', 'c.md'), '# Nested C');
    await writeFile(join(cloneDir, 'docs', 'notes.txt'), 'not markdown');
    await writeFile(join(cloneDir, 'src', 'index.ts'), 'export const x = 1;');
    // A symlink inside a search root must never be followed.
    await symlink(join(cloneDir, 'specs', 'a.md'), join(cloneDir, 'docs', 'link.md')).catch(() => {});
  });

  afterAll(async () => {
    await rm(cloneRoot, { recursive: true, force: true });
  });

  it('lists every .md under the search roots recursively, with path + size + mtime (AC-1/AC-3)', async () => {
    const reader = new FsContextReader(clonePathFor, ['specs/', 'docs/', 'insights/']);
    const files = await reader.listMarkdown(REPO);
    const paths = files.map((f) => f.path).sort();
    expect(paths).toEqual(['docs/b.md', 'docs/nested/c.md', 'specs/a.md']);
    for (const f of files) {
      expect(typeof f.size).toBe('number');
      expect(f.size!).toBeGreaterThan(0);
      expect(typeof f.updated_at).toBe('string');
      // ISO timestamp
      expect(Number.isNaN(Date.parse(f.updated_at!))).toBe(false);
    }
  });

  it('excludes non-markdown files and does not follow symlinks', async () => {
    const reader = new FsContextReader(clonePathFor, ['docs/']);
    const paths = (await reader.listMarkdown(REPO)).map((f) => f.path);
    expect(paths).not.toContain('docs/notes.txt');
    expect(paths).not.toContain('docs/link.md');
  });

  it('reads NO file content during listing — result carries metadata only, no content (perf NFR)', async () => {
    const reader = new FsContextReader(clonePathFor, ['specs/', 'docs/']);
    const files = await reader.listMarkdown(REPO);
    expect(files.length).toBeGreaterThan(0);
    // The walk uses readdir + stat only; content is never read into SpecFile.
    for (const f of files) {
      expect(f.content == null).toBe(true);
    }
  });

  it('returns [] when the clone directory does not exist (AC-4)', async () => {
    const reader = new FsContextReader(() => join(cloneRoot, 'no', 'such', 'clone'), ['specs/']);
    expect(await reader.listMarkdown(REPO)).toEqual([]);
  });

  it('skips a missing search root cleanly', async () => {
    const reader = new FsContextReader(clonePathFor, ['does-not-exist/', 'specs/']);
    const paths = (await reader.listMarkdown(REPO)).map((f) => f.path);
    expect(paths).toEqual(['specs/a.md']);
  });

  it('readFile returns the content of an in-clone document', async () => {
    const reader = new FsContextReader(clonePathFor, ['specs/']);
    expect(await reader.readFile(REPO, 'specs/a.md')).toBe('# Spec A\nbody');
  });

  it('readFile rejects a traversal / absolute / scheme path with null (guard — AC-5)', async () => {
    // The guard (isSafeContextPath, unit-tested in context-helpers) runs before
    // any fs access in the adapter; these paths never reach `fsReadFile`.
    const reader = new FsContextReader(clonePathFor, ['specs/']);
    expect(await reader.readFile(REPO, '../../../etc/passwd')).toBeNull();
    expect(await reader.readFile(REPO, '/etc/passwd')).toBeNull();
    expect(await reader.readFile(REPO, 'file:///etc/passwd')).toBeNull();
    expect(await reader.readFile(REPO, 'specs/../../secret.md')).toBeNull();
  });

  it('readFile returns null for a missing in-clone file (read fails)', async () => {
    const reader = new FsContextReader(clonePathFor, ['specs/']);
    expect(await reader.readFile(REPO, 'specs/missing.md')).toBeNull();
  });
});
