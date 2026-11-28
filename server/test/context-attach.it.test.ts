import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[context-attach] Docker not available — skipping integration tests.');
}

/**
 * Step 7 — attaching project-context documents to agents and skills (AC-10..AC-13).
 * A change to `context_files` persists ONLY the path, and leaves the version
 * number unchanged without writing a version-snapshot row.
 */
d('attach context_files (agents & skills)', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  const agentBody = {
    name: 'Context Agent',
    provider: 'openai' as const,
    model: 'gpt-4o-mini',
    system_prompt: 'Review the diff.',
  };

  it('attaching a document to an agent persists only the path and returns it (AC-10)', async () => {
    const app = await makeApp();
    const agentId = (await app.inject({ method: 'POST', url: '/agents', payload: agentBody })).json()
      .id as string;

    const res = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}`,
      payload: { context_files: ['specs/architecture.md'] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().context_files).toEqual(['specs/architecture.md']);

    const [row] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, agentId));
    expect(row!.contextFiles).toEqual(['specs/architecture.md']);
    await app.close();
  });

  it('reordering an agent\'s documents persists the new full ordered array (AC-12)', async () => {
    const app = await makeApp();
    const agentId = (await app.inject({ method: 'POST', url: '/agents', payload: agentBody })).json()
      .id as string;

    await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}`,
      payload: { context_files: ['a.md', 'b.md', 'c.md'] },
    });
    const reordered = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}`,
      payload: { context_files: ['c.md', 'a.md', 'b.md'] },
    });
    expect(reordered.json().context_files).toEqual(['c.md', 'a.md', 'b.md']);
    await app.close();
  });

  it('a context_files change leaves agent.version unchanged and writes NO agent_versions row (AC-13)', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/agents', payload: agentBody });
    const agentId = created.json().id as string;
    expect(created.json().version).toBe(1);

    const before = await pg.handle.db
      .select()
      .from(t.agentVersions)
      .where(eq(t.agentVersions.agentId, agentId));
    expect(before).toHaveLength(1);

    const res = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}`,
      payload: { context_files: ['specs/x.md'] },
    });
    // Version unchanged…
    expect(res.json().version).toBe(1);

    // …and no new snapshot row.
    const after = await pg.handle.db
      .select()
      .from(t.agentVersions)
      .where(eq(t.agentVersions.agentId, agentId));
    expect(after).toHaveLength(1);
    await app.close();
  });

  it('a real config change still bumps the version even alongside a context_files edit', async () => {
    const app = await makeApp();
    const agentId = (await app.inject({ method: 'POST', url: '/agents', payload: agentBody })).json()
      .id as string;

    const res = await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}`,
      payload: { model: 'gpt-4o', context_files: ['specs/x.md'] },
    });
    expect(res.json().version).toBe(2);
    expect(res.json().context_files).toEqual(['specs/x.md']);
    await app.close();
  });

  it('attaching a document to a skill persists only the path (AC-11) without bumping the version', async () => {
    const app = await makeApp();
    const created = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'Context Skill', body: 'Some rubric body.' },
    });
    const skillId = created.json().id as string;
    expect(created.json().version).toBe(1);

    const res = await app.inject({
      method: 'PUT',
      url: `/skills/${skillId}`,
      payload: { context_files: ['docs/guide.md'] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().context_files).toEqual(['docs/guide.md']);
    // A context_files-only edit does not bump the skill version.
    expect(res.json().version).toBe(1);

    const [row] = await pg.handle.db.select().from(t.skills).where(eq(t.skills.id, skillId));
    expect(row!.contextFiles).toEqual(['docs/guide.md']);

    const versions = await pg.handle.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId));
    expect(versions).toHaveLength(1);
    await app.close();
  });

  it('accepts context_files at agent and skill creation time', async () => {
    const app = await makeApp();
    const agent = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { ...agentBody, context_files: ['specs/created.md'] },
    });
    expect(agent.json().context_files).toEqual(['specs/created.md']);

    const skill = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'Created Skill', body: 'body', context_files: ['docs/created.md'] },
    });
    expect(skill.json().context_files).toEqual(['docs/created.md']);
    await app.close();
  });
});
