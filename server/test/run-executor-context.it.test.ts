import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockContextReader } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import type { Review, SpecRead } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

/** One valid finding on line 11 — enough to drive a full run to `done`. */
const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

let repoSeq = 0;
async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `ctx-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting.',
    })
    .returning();
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

/**
 * Step-13 integration: the run executor assembles project context from the
 * agent's + enabled linked skills' `context_files`, reading each from the PR's
 * clone via the injected `MockContextReader` (never `node:fs`), and records the
 * result in `run_traces.specs_read`. Covers AC-20/21/22/24/26/27.
 */
d('run executor · project context (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(reader: MockContextReader, llm?: MockLLMProvider) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        contextReader: reader,
        llm: { openai: llm ?? new MockLLMProvider('openai', { structured: REVIEW_FIXTURE }) },
      },
    });
  }

  /**
   * Poll the trace endpoint until the background run has persisted its trace.
   * Reviews are fire-and-forget with no queue (see server/CLAUDE.md), so under a
   * cold testcontainers Postgres the full pipeline (index + ground + review) can
   * take well over a second — poll generously to stay deterministic.
   */
  async function fetchTrace(app: Awaited<ReturnType<typeof buildApp>>, runId: string) {
    for (let i = 0; i < 1200; i++) {
      const res = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
      if (res.statusCode === 200) return res.json();
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`trace for run ${runId} never became available`);
  }

  async function runWithAgent(app: Awaited<ReturnType<typeof buildApp>>, agentId: string, prId: string, expected: number) {
    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${prId}/review`,
      payload: { agentId },
    });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    // Generous budget: the background review is unqueued and a cold testcontainers
    // Postgres can push a single run past the default 10s.
    await waitForPrRuns(pg.handle.db, prId, { expected, timeoutMs: 60_000 });
    return runId as string;
  }

  it('AC-20 — reads the agent’s attached docs from the PR clone and traces them', async () => {
    const reader = new MockContextReader({ contents: { 'docs/rules.md': '# Rules\nAlways lock the door.' } });
    const app = await appWith(reader);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx20',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/rules.md'],
        },
      })
    ).json();

    const runId = await runWithAgent(app, agent.id, pr.id, 1);
    const trace = await fetchTrace(app, runId);

    // The reader was asked for the attached path.
    expect(reader.readFileCalls).toContain('docs/rules.md');
    // The trace records the read document with path + token count + status.
    const read = trace.specs_read as SpecRead[];
    expect(read).toEqual([{ path: 'docs/rules.md', tokens: expect.any(Number), status: 'read' }]);
    // The document body reached the `## Project context` prompt block.
    expect(trace.prompt_assembly.specs).toContain('Always lock the door.');

    await app.close();
  });

  it('AC-21 — also reads docs of every enabled linked skill', async () => {
    const reader = new MockContextReader({
      contents: {
        'docs/agent.md': '# Agent doc\nagent-invariant',
        'docs/skill.md': '# Skill doc\nskill-invariant',
      },
    });
    const app = await appWith(reader);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx21',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/agent.md'],
        },
      })
    ).json();
    const skill = (
      await app.inject({
        method: 'POST',
        url: '/skills',
        payload: { name: 'ctx21-skill', body: '## Rubric', context_files: ['docs/skill.md'] },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [skill.id] } });

    const runId = await runWithAgent(app, agent.id, pr.id, 1);
    const trace = await fetchTrace(app, runId);

    const paths = (trace.specs_read as SpecRead[]).map((r) => r.path);
    expect(paths).toEqual(['docs/agent.md', 'docs/skill.md']);
    expect(trace.prompt_assembly.specs).toContain('agent-invariant');
    expect(trace.prompt_assembly.specs).toContain('skill-invariant');

    await app.close();
  });

  it('AC-21 — does NOT read docs of a DISABLED linked skill', async () => {
    const reader = new MockContextReader({
      contents: { 'docs/agent.md': '# a\nagent-only', 'docs/skill.md': '# s\nskill-hidden' },
    });
    const app = await appWith(reader);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx21d',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/agent.md'],
        },
      })
    ).json();
    const skill = (
      await app.inject({
        method: 'POST',
        url: '/skills',
        payload: { name: 'ctx21d-skill', body: '## R', context_files: ['docs/skill.md'], enabled: false },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [skill.id] } });

    const runId = await runWithAgent(app, agent.id, pr.id, 1);
    const trace = await fetchTrace(app, runId);

    const paths = (trace.specs_read as SpecRead[]).map((r) => r.path);
    expect(paths).toEqual(['docs/agent.md']);
    expect(reader.readFileCalls).not.toContain('docs/skill.md');

    await app.close();
  });

  it('AC-22 — dedupes a shared path agent-first, reading it once', async () => {
    const reader = new MockContextReader({ contents: { 'docs/shared.md': '# Shared\nshared-body' } });
    const app = await appWith(reader);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx22',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/shared.md'],
        },
      })
    ).json();
    const skill = (
      await app.inject({
        method: 'POST',
        url: '/skills',
        payload: { name: 'ctx22-skill', body: '## R', context_files: ['docs/shared.md'] },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [skill.id] } });

    const runId = await runWithAgent(app, agent.id, pr.id, 1);
    const trace = await fetchTrace(app, runId);

    // One trace row for the deduped path; the reader saw it exactly once.
    const read = trace.specs_read as SpecRead[];
    expect(read.map((r) => r.path)).toEqual(['docs/shared.md']);
    expect(reader.readFileCalls.filter((p) => p === 'docs/shared.md')).toHaveLength(1);

    await app.close();
  });

  it('AC-26/27 — an unreadable doc completes the run and is traced as missing', async () => {
    // No `contents` entry for the path → MockContextReader returns null (as an
    // unreadable / rejected doc would). The run must still complete.
    const reader = new MockContextReader({ contents: {} });
    const app = await appWith(reader);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx26',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/missing.md'],
        },
      })
    ).json();

    const runId = await runWithAgent(app, agent.id, pr.id, 1);
    const trace = await fetchTrace(app, runId);

    // Run reached a review (completed) despite the unreadable doc (AC-26).
    expect(trace.stats.findings).toBeGreaterThanOrEqual(0);
    const read = trace.specs_read as SpecRead[];
    expect(read).toEqual([{ path: 'docs/missing.md', tokens: 0, status: 'missing' }]);
    // No readable doc → section omitted (AC-25).
    expect(trace.prompt_assembly.specs).toBeNull();

    // The run row itself is terminal-done, not failed.
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(runs.some((r) => r.id === runId && r.status === 'done')).toBe(true);

    await app.close();
  });

  it('AC-24 — assembling context issues no extra model call vs a run with no docs', async () => {
    const { pr: prNoDocs } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const { pr: prWithDocs } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const llmNoDocs = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    const appNoDocs = await appWith(new MockContextReader({ contents: {} }), llmNoDocs);
    const bare = (
      await appNoDocs.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Ctx24a', provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();
    const runNoDocs = await runWithAgent(appNoDocs, bare.id, prNoDocs.id, 1);
    await fetchTrace(appNoDocs, runNoDocs);
    const callsWithoutDocs = llmNoDocs.calls.length;
    await appNoDocs.close();

    const llmWithDocs = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    const appWithDocs = await appWith(
      new MockContextReader({ contents: { 'docs/rules.md': '# Rules\nlock the door' } }),
      llmWithDocs,
    );
    const withDocs = (
      await appWithDocs.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: 'Ctx24b',
          provider: 'openai',
          model: 'gpt-4.1',
          system_prompt: 'sec',
          context_files: ['docs/rules.md'],
        },
      })
    ).json();
    const runWithDocs = await runWithAgent(appWithDocs, withDocs.id, prWithDocs.id, 1);
    const trace = await fetchTrace(appWithDocs, runWithDocs);
    const callsWithDocs = llmWithDocs.calls.length;
    await appWithDocs.close();

    // The doc reached the prompt (the run genuinely used context) …
    expect(trace.prompt_assembly.specs).toContain('lock the door');
    // … yet the number of model calls is identical: the assembly is I/O only.
    expect(callsWithDocs).toBe(callsWithoutDocs);
  });
});
