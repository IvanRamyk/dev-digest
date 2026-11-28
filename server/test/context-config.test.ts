import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/platform/config.js';

/**
 * Step 9 (AC-2) — `contextRoots` on AppConfig, sourced from
 * DEVDIGEST_CONTEXT_ROOTS. Defaults to specs/ docs/ insights/; a comma-separated
 * value is split, trimmed, and empties dropped.
 */
describe('config.contextRoots', () => {
  const base = { NODE_ENV: 'test' } as NodeJS.ProcessEnv;

  it('defaults to specs/, docs/, insights/ when the env var is unset', () => {
    const cfg = loadConfig(base);
    expect(cfg.contextRoots).toEqual(['specs/', 'docs/', 'insights/']);
  });

  it('defaults when the env var is empty or only separators/whitespace', () => {
    expect(loadConfig({ ...base, DEVDIGEST_CONTEXT_ROOTS: '' }).contextRoots).toEqual([
      'specs/',
      'docs/',
      'insights/',
    ]);
    expect(loadConfig({ ...base, DEVDIGEST_CONTEXT_ROOTS: ' , , ' }).contextRoots).toEqual([
      'specs/',
      'docs/',
      'insights/',
    ]);
  });

  it('comma-splits, trims, and drops empty entries', () => {
    const cfg = loadConfig({
      ...base,
      DEVDIGEST_CONTEXT_ROOTS: ' rfcs/ , docs/architecture ,, adr/ ',
    });
    expect(cfg.contextRoots).toEqual(['rfcs/', 'docs/architecture', 'adr/']);
  });
});
