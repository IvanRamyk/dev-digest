import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import type { RepoRef } from '@devdigest/shared';
import * as t from '../../db/schema.js';

/**
 * context module data-access. The context reader resolves a repo id (from the
 * route) to its `owner/name` `RepoRef` so the adapter can locate the clone.
 *
 * This reads the `repos` table, which `modules/repos` owns. That is a deliberate,
 * declared cross-module read (same trade-off written up for the conventions
 * miners, server/INSIGHTS.md 2026-08-08): a single workspace-scoped id→owner/name
 * lookup does not justify a shared facade or a passthrough on the repos service.
 * Reads only; never writes the table.
 */
export class ContextRepository {
  constructor(private db: Db) {}

  /** The `owner/name` of a repo in this workspace, or undefined (route → 404). */
  async repoRef(workspaceId: string, id: string): Promise<RepoRef | undefined> {
    const [row] = await this.db
      .select({ owner: t.repos.owner, name: t.repos.name })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, id)));
    return row ? { owner: row.owner, name: row.name } : undefined;
  }
}
