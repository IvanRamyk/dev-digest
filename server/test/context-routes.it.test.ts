import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockContextReader } from '../src/adapters/mocks.js';
import type { SpecFile } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[context-routes] Docker not available — skipping integration tests.');
}

/**
 * Step 8 — the context routes against a seeded DB. The `context` module is wired
 * into modules/index.ts (step 13), so buildApp registers it; this test only injects
 * a MockContextReader override (the fs walk is unit-tested separately in
 * context-reader.test.ts).
 *
 * Covers: GET /repos/:id/context returns the reader's list (AC-1/AC-3), returns []
 * when the clone yields nothing (AC-4), 404 for an unknown repo, and the guarded
 * content endpoint (AC-7/AC-15) including a rejected path → 404.
 */
d('GET /repos/:id/context', () => {
  let pg: PgFixture;
  let repoId: string;

  const FILES: SpecFile[] = [
    { path: 'specs/a.md', size: 12, updated_at: '2026-08-01T00:00:00.000Z' },
    { path: 'docs/b.md', size: 7, updated_at: '2026-08-02T00:00:00.000Z' },
  ];

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db
      .select({ id: t.workspaces.id })
      .from(t.workspaces)
      .where(eq(t.workspaces.name, 'default'));
    const [repo] = await pg.handle.db
      .select({ id: t.repos.id })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, ws!.id), eq(t.repos.fullName, 'acme/payments-api')));
    repoId = repo!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp(reader: MockContextReader) {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), contextReader: reader },
    });
    // The `context` module is registered by buildApp via modules/index.ts (step 13).
    return app;
  }

  it('returns the reader document list for a seeded repo (AC-1/AC-3)', async () => {
    const app = await makeApp(new MockContextReader({ files: FILES }));
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(FILES);
    await app.close();
  });

  it('returns [] when the reader finds no documents (e.g. no clone) (AC-4)', async () => {
    const app = await makeApp(new MockContextReader({ files: [] }));
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
    await app.close();
  });

  it('404s for a repo that is not in the workspace', async () => {
    const app = await makeApp(new MockContextReader({ files: FILES }));
    const ghost = '00000000-0000-0000-0000-000000000000';
    const res = await app.inject({ method: 'GET', url: `/repos/${ghost}/context` });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('serves a document body via the guarded content endpoint (AC-7/AC-15)', async () => {
    const app = await makeApp(new MockContextReader({ contents: { 'specs/a.md': '# Spec A' } }));
    const res = await app.inject({
      method: 'GET',
      url: `/repos/${repoId}/context/file?path=specs/a.md`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ path: 'specs/a.md', content: '# Spec A' });
    await app.close();
  });

  it('404s when the reader returns null for the requested path (rejected / unreadable)', async () => {
    const app = await makeApp(new MockContextReader({ contents: {} }));
    const res = await app.inject({
      method: 'GET',
      url: `/repos/${repoId}/context/file?path=specs/missing.md`,
    });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('422s when the required ?path is missing', async () => {
    const app = await makeApp(new MockContextReader());
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/file` });
    expect(res.statusCode).toBe(422);
    await app.close();
  });
});
