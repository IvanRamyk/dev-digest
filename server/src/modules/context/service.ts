import type { Container } from '../../platform/container.js';
import type { RepoRef, SpecFile, SpecRead } from '@devdigest/shared';
import { ContextRepository } from './repository.js';
import { budgetDocuments, dedupeByPath, type ReadDoc } from './helpers.js';

/**
 * context service — application layer for project-context documents.
 *
 * All I/O crosses two seams: the `ContextReader` port (`container.contextReader`)
 * for filesystem access, and this module's `repository.ts` for the id→owner/name
 * lookup. The service itself holds no `node:fs` and no raw SQL (O4). The
 * budgeting decisions are pure helpers (impure read → pure decide).
 */

/** Result of assembling one run's project context. */
export interface AssembledContext {
  /** Truncated, budgeted document bodies for the `## Project context` prompt block. */
  specs: string[];
  /** One trace row per considered document (read / missing / dropped). */
  read: SpecRead[];
}

const EMPTY_ASSEMBLY: AssembledContext = { specs: [], read: [] };

export class ContextService {
  private repo: ContextRepository;

  constructor(private container: Container) {
    this.repo = new ContextRepository(container.db);
  }

  /**
   * The project-context document list for a repo (AC-1/AC-3). Metadata only.
   * Returns undefined when the repo isn't in this workspace (route → 404);
   * returns `[]` when there is no clone on disk (AC-4).
   */
  async list(workspaceId: string, repoId: string): Promise<SpecFile[] | undefined> {
    const ref = await this.repo.repoRef(workspaceId, repoId);
    if (!ref) return undefined;
    return this.container.contextReader.listMarkdown(ref);
  }

  /**
   * One document's markdown content for preview (AC-7/AC-15). Returns undefined
   * when the repo isn't in this workspace (route → 404); returns `null` when the
   * path is rejected by the guard or cannot be read (route → 404).
   */
  async readOne(
    workspaceId: string,
    repoId: string,
    path: string,
  ): Promise<string | null | undefined> {
    const ref = await this.repo.repoRef(workspaceId, repoId);
    if (!ref) return undefined;
    return this.container.contextReader.readFile(ref, path);
  }

  /**
   * Assemble one run's project context (AC-20..AC-30). Reads each attached path
   * from the PR's clone via the reader port, dedupes agent-first by path (AC-22),
   * then budgets the deduped set (truncate → token-budget) purely.
   *
   * NEVER throws and issues NO model call — a total failure degrades to an empty
   * assembly so a review never fails on context (reliability NFR, AC-24/26).
   */
  async assembleContext(repo: RepoRef, paths: string[]): Promise<AssembledContext> {
    try {
      // Dedupe paths agent-first BEFORE reading, so a path attached to both the
      // agent and a linked skill hits the filesystem only once (AC-22). `Set`
      // preserves first-insertion order, and `paths` arrives agent-first.
      const uniquePaths = [...new Set(paths)];
      const reads: ReadDoc[] = [];
      for (const path of uniquePaths) {
        const content = await this.container.contextReader.readFile(repo, path);
        reads.push({ path, content });
      }
      // Defensive: reads are already unique by path, but keep the pure dedupe pass
      // so the invariant is enforced in one place.
      const deduped = dedupeByPath(reads);
      return budgetDocuments(deduped);
    } catch {
      return EMPTY_ASSEMBLY;
    }
  }
}
