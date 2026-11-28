import { readdir, stat, readFile as fsReadFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import type { ContextReader, RepoRef, SpecFile } from '@devdigest/shared';
import { isSafeContextPath } from '../../modules/context/helpers.js';
import { MARKDOWN_EXT, MAX_REPO_FILE_BYTES } from '../../modules/context/constants.js';

/**
 * ContextReader impl over the local git clone.
 *
 * `listMarkdown` walks the configured search roots METADATA-ONLY (`readdir` +
 * `stat`, never reading file contents — perf NFR) and returns every `*.md` with
 * its repository-relative posix path, byte size and last-modified time. A missing
 * clone dir or a missing root is skipped cleanly, so the list degrades to `[]`
 * rather than throwing (AC-4).
 *
 * `readFile` applies the path guard FIRST (before any filesystem access, AC-5),
 * then reads and bounds the content at `MAX_REPO_FILE_BYTES`. Any rejection or
 * read failure returns `null` (the assembly facade records it as missing).
 *
 * This adapter is the ONLY place the walk touches `node:fs`; the module's
 * `service.ts` stays fs-free (O4).
 */
export class FsContextReader implements ContextReader {
  constructor(
    private readonly clonePathFor: (repo: RepoRef) => string,
    private readonly contextRoots: string[],
  ) {}

  async listMarkdown(repo: RepoRef): Promise<SpecFile[]> {
    const cloneDir = this.clonePathFor(repo);
    const out: SpecFile[] = [];
    for (const root of this.contextRoots) {
      // A search root may itself be nested (e.g. `docs/adr`). Normalize away a
      // trailing slash so `join` stays clean and `relative` is anchored at the clone.
      const rel = root.replace(/\/+$/, '');
      const rootAbs = join(cloneDir, rel);
      await this.walkDir(cloneDir, rootAbs, out);
    }
    return out;
  }

  private async walkDir(cloneDir: string, dir: string, out: SpecFile[]): Promise<void> {
    let entries: Dirent[];
    try {
      entries = (await readdir(dir, { withFileTypes: true })) as Dirent[];
    } catch {
      // Missing clone dir, missing root, or an unreadable directory — skip
      // cleanly so the rest of the listing still returns (AC-4).
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue; // never follow symlinks (loops, perf)
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        await this.walkDir(cloneDir, full, out);
        continue;
      }
      if (!entry.isFile()) continue;
      if (extname(entry.name).toLowerCase() !== MARKDOWN_EXT) continue;

      let info;
      try {
        info = await stat(full);
      } catch {
        continue;
      }
      // Posix-style, clone-relative path (platform-agnostic, matches pr_files.path).
      const path = relative(cloneDir, full).split(sep).join('/');
      out.push({ path, size: info.size, updated_at: info.mtime.toISOString() });
    }
  }

  async readFile(repo: RepoRef, path: string): Promise<string | null> {
    const cloneDir = this.clonePathFor(repo);
    // Guard BEFORE any filesystem access (AC-5).
    if (!isSafeContextPath(cloneDir, path)) return null;
    const abs = resolve(cloneDir, path);
    try {
      const body = await fsReadFile(abs, 'utf8');
      return body.length > MAX_REPO_FILE_BYTES ? body.slice(0, MAX_REPO_FILE_BYTES) : body;
    } catch {
      return null;
    }
  }
}
