import { describe, it, expect } from 'vitest';
import { ContextService } from '../src/modules/context/service.js';
import { MockContextReader, MockLLMProvider } from '../src/adapters/mocks.js';
import type { Container } from '../src/platform/container.js';
import type { RepoRef } from '@devdigest/shared';

const REPO: RepoRef = { owner: 'owner', name: 'repo' };

/**
 * Step 6 — the per-run assembly facade. Reads via the ContextReader port, dedupes
 * agent-first, budgets purely, records missing, never throws, and issues no model
 * call (AC-22/24/25/26/27). `assembleContext` takes a RepoRef directly, so no DB
 * is needed — the container stub only supplies the reader (+ an LLM to prove it is
 * never touched).
 */
function makeService(reader: MockContextReader, llm: MockLLMProvider): ContextService {
  const container = {
    db: {} as unknown,
    contextReader: reader,
    // present but must never be called during assembly (AC-24)
    llm: async () => llm,
  } as unknown as Container;
  return new ContextService(container);
}

describe('ContextService.assembleContext', () => {
  it('reads attached docs, dedupes by path (agent-first), records missing (AC-22/27)', async () => {
    const reader = new MockContextReader({
      contents: { 'specs/a.md': 'alpha', 'docs/b.md': 'beta' },
    });
    const llm = new MockLLMProvider();
    const service = makeService(reader, llm);

    const out = await service.assembleContext(REPO, ['specs/a.md', 'docs/b.md', 'specs/a.md', 'gone.md']);

    expect(out.specs).toEqual(['alpha', 'beta']);
    expect(out.read).toEqual([
      { path: 'specs/a.md', tokens: 2, status: 'read' },
      { path: 'docs/b.md', tokens: 1, status: 'read' },
      { path: 'gone.md', tokens: 0, status: 'missing' },
    ]);
    // Deduped BEFORE the second read of specs/a.md — the reader saw it once per unique path.
    expect(reader.readFileCalls).toEqual(['specs/a.md', 'docs/b.md', 'gone.md']);
    // The duplicate is dropped from the assembled set, not re-read into specs.
    expect(out.specs.filter((s) => s === 'alpha')).toHaveLength(1);
  });

  it('issues NO model call during assembly (AC-24)', async () => {
    const reader = new MockContextReader({ contents: { 'specs/a.md': 'alpha' } });
    const llm = new MockLLMProvider();
    const service = makeService(reader, llm);

    await service.assembleContext(REPO, ['specs/a.md']);
    expect(llm.calls).toHaveLength(0);
  });

  it('empty input → empty output (AC-25)', async () => {
    const service = makeService(new MockContextReader(), new MockLLMProvider());
    expect(await service.assembleContext(REPO, [])).toEqual({ specs: [], read: [] });
  });

  it('omits an unreadable-only run from specs (AC-25/27)', async () => {
    const service = makeService(new MockContextReader({ contents: {} }), new MockLLMProvider());
    const out = await service.assembleContext(REPO, ['missing1.md', 'missing2.md']);
    expect(out.specs).toEqual([]);
    expect(out.read.every((r) => r.status === 'missing')).toBe(true);
  });

  it('never throws — a reader that rejects degrades to an empty assembly (reliability NFR)', async () => {
    const reader = new MockContextReader();
    reader.readFile = async () => {
      throw new Error('disk on fire');
    };
    const service = makeService(reader, new MockLLMProvider());
    const out = await service.assembleContext(REPO, ['specs/a.md']);
    expect(out).toEqual({ specs: [], read: [] });
  });
});
