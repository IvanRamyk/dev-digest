# Development Plan — Project Context

**Date:** 2026-08-29 · **Packages:** server / client / reviewer-core (read-only) / e2e
**Spec:** `specs/2026-08-29-project-context.md` (Status: draft) — authoritative; AC-1…AC-34 carried verbatim into §8.
**Execution mode:** 2 implementers (A = server, B = client), 4 waves. Wave 1 is a single-owner serialized handoff (migration + `vendor/shared/` contracts + client copy re-sync) that both slices depend on.
**Assumptions:**
- The spec is `Status: draft`. It is plannable; nobody changes that status here.
- `reviewer-core/src/prompt.ts` needs **no change** — it already renders `## Project context` from `PromptParts.specs` and wraps each entry. This feature only supplies the array. Confirmed at `prompt.ts:125-128,145`.
- Attachment storage is a new dedicated `context_files jsonb` column on **both** `agents` and `skills` (not a reuse of `skills.evidence_files`, which is semantically "convention evidence"). This keeps `isConfigChange` / `AgentVersionConfig` cleanly free of it (AC-13) and mirrors the `skills.evidence_files` `$type<string[]>()` precedent (`schema/skills.ts:19`).
- Answers approved by the user: multi mode; `specs_read` widens to `{ path, tokens, status }` objects; new `context` server module (`repos` untouched); hand-rolled `fs` recursion, metadata-only, no glob dep; `AppConfig.contextRoots: string[]` via `DEVDIGEST_CONTEXT_ROOTS` (comma-split, default `specs/ docs/ insights/`); new path guard in the `context` module = octokit's reject rules **plus** a `resolve(cloneDir, path)` containment check.

## 1. Scope

**In:**
- A server `context` module: a metadata-only markdown reader over the local clone (AC-1…AC-5), a per-document content read (AC-7/AC-15 source), and a per-run assembly facade that reads + dedupes + truncates + budgets attached documents (AC-20…AC-30).
- New persisted attachment sets: `agents.context_files` and `skills.context_files` (AC-10…AC-13), exposed on the `Agent`/`Skill` DTOs and updatable via the agent/skill routes.
- Widened `RunTrace.specs_read` from `string[]` to `{ path, tokens, status }[]` (AC-27, AC-30, AC-31), plus the two hardcoded `specs_read: []` sites in `run-executor.ts` wired to the real assembly result.
- Client: a Project Context page under `WORKSPACE` nav (AC-6…AC-9), an agent **Context** tab and a skill **Project context** section that attach/reorder/filter documents and show a live token total (AC-10…AC-19), and trace rendering of the widened `specs_read` (AC-32) and the existing `## Project context` prompt block label (AC-33).
- `DEVDIGEST_CONTEXT_ROOTS` config field (AC-2).

**Out (spec Non-goals — do not build):**
- Automatic document selection; editing/creating/uploading/deleting documents; the `COVERAGE`/`chunks`/`Used by N agents` gauges; the `POST /repos/:id/context/reindex` endpoint and `useReindexContext` (stays uncalled); attaching from the Project Context page; versioning attachment changes; re-ordering the assembled prompt blocks (`## Repo skeleton` stays before `## Project context`); wiring `memory_pulled`; the CI runner; binding an attachment to one repository.
- **Attachment paths stay OUT of versioning** — `context_files` must not enter `isConfigChange` (`agents/helpers.ts:61-85`) or `AgentVersionConfig` (`knowledge.ts:267-276`). Verified by AC-13.
- No `reviewer-core` change of any kind (Hard invariant O1: zero I/O; the engine already has the untrusted-wrapping the spec relies on).

## 2. Affected surface

| Package | Layer | File | What changes | Owner |
|---|---|---|---|---|
| server | db/schema | `server/src/db/schema/agents.ts:8-36` | add `contextFiles: jsonb('context_files').$type<string[]>()` to `agents` | A |
| server | db/schema | `server/src/db/schema/skills.ts:5-21` | add `contextFiles: jsonb('context_files').$type<string[]>()` to `skills` | A |
| server | db/migration | `server/src/db/migrations/0014_*.sql` (new, generated) | two `ADD COLUMN ... jsonb` | A |
| server | ring 1 · contract | `server/src/vendor/shared/contracts/trace.ts:89` | widen `specs_read` to `z.array(SpecRead)` where `SpecRead = { path, tokens, status: 'read'\|'missing'\|'dropped' }` | A |
| server | ring 1 · contract | `server/src/vendor/shared/contracts/knowledge.ts:237-277` | add `context_files: z.array(z.string()).nullish()` to `Agent` and `Skill` DTOs; **do not** touch `AgentVersionConfig` | A |
| client | tier 0 · vendor copy | `client/src/vendor/shared/contracts/trace.ts:89` | hand-sync the widened `specs_read` | A (wave 1 handoff) |
| client | tier 0 · vendor copy | `client/src/vendor/shared/contracts/knowledge.ts` | hand-sync `context_files` on `Agent`/`Skill` | A (wave 1 handoff) |
| server | platform | `server/src/platform/config.ts:15-93` | add `DEVDIGEST_CONTEXT_ROOTS` env + `contextRoots: string[]` on `AppConfig` | A |
| server | modules (new) | `server/src/modules/context/{routes,service,repository,helpers,constants}.ts` | the reader + path guard + walk + assembly facade | A |
| server | modules | `server/src/modules/index.ts:1-43` | one import + one entry: `context` | A (wave 3) |
| server | platform | `server/src/platform/container.ts` | wire a `ContextReader` facade port + `ContainerOverrides` + mock (see §3, O2/O3) | A |
| server | adapters/mocks | `server/src/adapters/mocks.ts` | `MockContextReader` | A |
| server | modules | `server/src/modules/reviews/run-executor.ts:315-316,491-492` | build assembly, pass `specs` to `reviewPullRequest`, write real `specs_read` on both paths | A (wave 3) |
| server | modules | `server/src/modules/agents/{routes,service,repository,helpers}.ts` | accept/persist/return `context_files`; keep it out of `isConfigChange` | A |
| server | modules | `server/src/modules/skills/{routes,service,repository}.ts` | `UpdateSkillBody` + create accept `context_files`; persist/return | A |
| client | tier 2 · access | `client/src/lib/hooks/*.ts`, `client/src/lib/query-keys.ts` | attach/update mutations for agent/skill context; `useContextFiles` already exists | B |
| client | tier 3/4 · route | `client/src/app/context/**` (new page) | Project Context page (AC-6…AC-9) | B |
| client | tier 4 · route-private | `client/src/app/agents/[id]/_components/AgentEditor/_components/ContextTab/**` (new) | agent Context tab (AC-10,12,14,15,16-19) | B |
| client | tier 4 · route-private | `client/src/app/skills/[id]/_components/SkillEditor/_components/ContextTab/**` (new) | skill Project-context section (AC-11) | B |
| client | tier 0 · vendor nav | `client/src/vendor/ui/nav.ts:20-42` | add a `context` item to the `WORKSPACE` group (AC-9) — see §3 note on the sanctioned exception | B (wave 3) |
| client | tier 4 · route-private | `client/src/app/.../RunTraceDrawer/_components/TraceBody/TraceBody.tsx:39-51` | render `specs_read` objects (path + tokens + status) — **breaking change** vs today's string map | B (wave 2, after handoff) |
| e2e | flow | `e2e/specs/*.flow.json` (new) | AC-6, AC-7, AC-15, AC-32, AC-33 browser flows | B |

Every file appears under exactly one owner — the partition holds. The only cross-owner coupling is wave 1 (A writes both `vendor/shared/` and the client copy) before B's contract-dependent steps.

```mermaid
flowchart TD
  subgraph clone["local clone <cloneDir>/<owner>/<name>"]
    md["*.md under contextRoots"]
  end
  md -->|"walkMarkdown (metadata only)"| reader["context/service.ts reader"]
  reader -->|"GET /repos/:id/context → SpecFile[]"| page["Project Context page (B)"]
  reader -->|"GET .../context/file?path= → content"| preview["Preview (page + Context tabs)"]
  attach["agents/skills.context_files (paths only)"] -->|"per run"| assembly["context assembly facade\nread · dedupe · truncate 64kB · budget 20k tok"]
  clone --> assembly
  assembly -->|"specs: string[]"| engine["reviewer-core assemblePrompt\n(## Project context, untrusted) — UNCHANGED"]
  assembly -->|"SpecRead[] {path,tokens,status}"| trace["run_traces.specs_read"]
  trace --> tracebody["TraceBody specs_read rows (B)"]
```

## 3. Constraints in force

| Constraint | Source | Effect on this plan |
|---|---|---|
| Onion inward-only; a new I/O dependency gets a **port** in `vendor/shared/adapters.ts` before an impl, plus `ContainerOverrides` + a mock | `onion-architecture` O2/O3; `server/CLAUDE.md` "Adding an adapter" | The filesystem-walking reader is I/O. It gets a `ContextReader` port so `run-executor` (a service path) consumes `container.contextReader`, never `node:fs`. Step 4 declares the port; step 8 wires container + mock. |
| `service.ts` holds no `node:fs`; `routes.ts` is transport only | O4/O5; `server/CLAUDE.md` Layer discipline | The `fs` walk + `readFile` live behind the `ContextReader` adapter impl, not in `context/service.ts`. `context/routes.ts` is one service call per route. |
| repo-intel/context facades **must degrade, never throw** | `server/CLAUDE.md` Gotchas; spec NFR reliability | Reader returns `[]` on any FS error (AC-4); assembly returns an empty set on reader rejection, matching `buildSkillBodies` catch (`run-executor.ts:373-375`). |
| Path guard: reject `..`, leading `/`, `://` **and** a `resolve(cloneDir, path)` containment check | AC-5; spec Untrusted-inputs; mirrors `isAllowedRepoFilePath` (`octokit.ts:28-31`) | New guard in `context/helpers.ts`, applied on every content read and every assembly read — paths are stored bare and replayed later, so re-validate every time. Rejection happens **before** any FS access (AC-5). |
| `reviewer-core` stays zero-I/O; the single injection defense is `INJECTION_GUARD` + `<untrusted>`; **no keyword scanning** | O1; `reviewer-core/CLAUDE.md` Hard invariants 1 & 5 | No engine edit. No document-text scanning anywhere. Containment is the existing `wrapUntrusted('spec-N', …)` (`prompt.ts:32,127`). |
| `vendor/shared/` is the ONE source of truth; `client/src/vendor/shared/` is a hand-synced copy TypeScript will not flag as stale | root `CLAUDE.md` Gotchas; `client/CLAUDE.md` | Contract widening (`specs_read`, `context_files`) is a **wave-1 serialized step**: server writes `server/src/vendor/shared/`, then the same owner hand-copies into `client/src/vendor/shared/` before any client step reads the new shape. |
| Never edit an applied migration; migrations don't run on boot | root `CLAUDE.md`; `server/CLAUDE.md` | New migration `0014_*` via `pnpm db:generate`; plan includes `cd server && pnpm db:migrate`. Latest applied is `0013_milky_dagger.sql`. |
| Attachment change bumps **no** version | AC-13; spec Non-goals | `context_files` excluded from `isConfigChange` and `AgentVersionConfig`. A dedicated repository method sets it without going through the versioning `update` path, or `update` is extended to set it without feeding `isConfigChange`. |
| A DB-backed test is `*.it.test.ts` | `server/CLAUDE.md`; `TESTING.md` | Every reader/assembly test that touches a seeded clone fixture or the DB carries `.it.test.ts`; pure token/dedupe/guard tests are plain `.test.ts`. |
| `nav.ts` lives under `src/vendor/ui/` (do-not-touch), but the Conventions entry set the sanctioned precedent for adding a `WORKSPACE`/`SKILLS LAB` item here | `nav.ts:34-38` comment; `specs/conventions.md` | Adding the `context` nav item follows that exact precedent (no upstream, `ShellContext` has no extension point). Note it in the PR; `architecture-reviewer` will see a vendor edit and should be told it is sanctioned. |
| `INSIGHTS.md` append-only via `engineering-insights` | root `CLAUDE.md` | If the drift/handoff bites, append — never rewrite. |

## 4. Skill contract

| Step | Skill | What it dictates here |
|---|---|---|
| 1 | `drizzle-orm-patterns`, `postgresql-table-design` | `jsonb` column, `$type<string[]>()`, nullable (no default needed — read as `?? []`); generated migration adds columns, no rewrite |
| 2 | `zod` | `SpecRead` object schema, discriminated `status` enum, `context_files` as `z.array(z.string()).nullish()`; `type-use-z-infer`, `type-export-schemas-and-types` |
| 3 | `typescript-expert` | hand-sync the client copy so the two contract files stay type-identical |
| 4 | `onion-architecture`, `typescript-expert` | `ContextReader` port shaped by what the caller needs (list metadata; read one file), not by `fs`'s surface |
| 5 | `onion-architecture`, `fastify-best-practices`, `security` | reader impl behind the port; path guard (A05 injection / path traversal); `routes.ts` transport-only |
| 6 | `onion-architecture` | assembly facade in `context/service.ts` (pure decisions) calling the reader port; dedupe/truncate/budget are pure helpers |
| 7 | `fastify-best-practices`, `zod`, `onion-architecture` | agent/skill routes accept `context_files`; keep it out of the versioning path |
| 8 | `onion-architecture` | container port wiring + `ContainerOverrides` + `MockContextReader` |
| 9 | `onion-architecture` | wire `run-executor` to the assembly; both success and error trace paths |
| 10 | `client-architecture`, `next-best-practices`, `react-best-practices` | Project Context page: thin `page.tsx`, hook in `src/lib/hooks/`, `Markdown` primitive for preview |
| 11 | `client-architecture`, `react-best-practices` | Context tabs: `styles.ts` `s`, token total derived-not-stored (AC-18), filter derived (AC-14), keys from factory (AC-15/16-19) |
| 12 | `client-architecture` | `TraceBody` renders `specs_read` objects; token estimate via `approxTokens` (`domain/tokens.ts`) |
| 13 | `react-testing-library` | `*.test.tsx` for the Context tab flows (AC-14, AC-16-19) |
| 14 | `mermaid-diagram` | (this plan's diagram only) |

## 5. Steps

### Wave 1 — serialized handoff (owner A). Migration + contracts + client copy. Nothing else starts until this wave's sync point.

1. **Add `context_files` columns and generate the migration.**
   - Package · layer: server · db/schema.
   - Files: `server/src/db/schema/agents.ts` (edit), `server/src/db/schema/skills.ts` (edit); new `server/src/db/migrations/0014_*.sql` via generator.
   - Change: add `contextFiles: jsonb('context_files').$type<string[]>()` (nullable) to both tables. Run `cd server && pnpm db:generate` then `pnpm db:migrate`.
   - Skill: `drizzle-orm-patterns`, `postgresql-table-design`.
   - Done when: `pnpm db:migrate` applies `0014`; `server/src/db/rows.ts` types expose `contextFiles` on both rows.
   - Depends on: —
   - Owner · wave: A · wave 1

2. **Widen the contracts in `server/src/vendor/shared/`.**
   - Package · layer: server · ring 1.
   - Files: `contracts/trace.ts:89` (edit), `contracts/knowledge.ts` (edit `Agent` ~L237, `Skill` ~L121).
   - Change: define `export const SpecRead = z.object({ path: z.string(), tokens: z.number().int(), status: z.enum(['read','missing','dropped']) })` and set `specs_read: z.array(SpecRead)`. Add `context_files: z.array(z.string()).nullish()` to `Agent` and `Skill`. **Do not** add it to `AgentVersionConfig` (AC-13). Export the `SpecRead` type.
   - Skill: `zod`.
   - Done when: `cd server && pnpm typecheck` — expect `run-executor.ts:316,492` to now type-error on `specs_read: []` (they need `SpecRead[]`; those two sites are fixed in step 9, this is the expected wave-1 breakage).
   - Depends on: —
   - Owner · wave: A · wave 1
   - Note: does not fully compile until step 9. Explicitly allowed within wave 1→3.

3. **Hand-sync the client copy.**
   - Package · layer: client · tier 0.
   - Files: `client/src/vendor/shared/contracts/trace.ts` (edit), `client/src/vendor/shared/contracts/knowledge.ts` (edit).
   - Change: copy the exact `SpecRead` + `specs_read` shape and the `context_files` additions from step 2. `SpecFile`/`IndexStatus` are already identical — leave them.
   - Skill: `typescript-expert`.
   - Done when: the two files are byte-equivalent to the server originals for the changed symbols; `cd client && pnpm typecheck` — expect `TraceBody.tsx:44` to now type-error (`sp` is an object, not a string). That is the wave-2 breaking change step 12 fixes.
   - Depends on: 2
   - Owner · wave: A · wave 1
   - **Sync point:** waves 2+ do not start until steps 1–3 are committed to the shared branch. B pulls before starting any contract-dependent step.

### Wave 2 — server build (A) ∥ client build (B), in parallel.

4. **Declare the `ContextReader` port.**
   - Package · layer: server · ring 1.
   - Files: `server/src/vendor/shared/adapters.ts` (edit) — or colocate in `context/` per the `depgraph`/`tokenizer` tolerated pattern; prefer `adapters.ts`.
   - Change: `interface ContextReader { listMarkdown(repo: RepoRef): Promise<SpecFile[]>; readFile(repo: RepoRef, path: string): Promise<string | null> }` (metadata-only list; `null` when the guard rejects or the read fails). Shape it by caller need, not `fs`.
   - Skill: `onion-architecture` (O2), `typescript-expert`.
   - Done when: `pnpm typecheck` passes for the interface.
   - Depends on: 3 (sync point) · Owner · wave: A · wave 2

5. **Implement the reader adapter + path guard + markdown walk.**
   - Package · layer: server · ring 3 (adapter) + `context/helpers.ts` (pure guard).
   - Files: new `server/src/adapters/context/index.ts` (impl), `server/src/modules/context/helpers.ts` (guard, pure), `server/src/modules/context/constants.ts`.
   - Change: metadata-only recursive walk of `config.contextRoots` under `git.clonePathFor(repo)` — `readdir({withFileTypes:true})`, skip symlinks, `stat` for size + mtime, filter `.md`, return `SpecFile[]` `{ path (repo-relative posix), size, updated_at }` **without reading contents** (perf NFR). Missing clone dir or missing root → skip cleanly → `[]` (AC-4). Model the walk on `repo-intel/pipeline/walk.ts:80-119`. `readFile` applies the guard first: reject `..`/leading-`/`/`://` **and** assert `resolve(cloneDir, path)` starts with `resolve(clonePathFor(repo))` before any FS call (AC-5), then read (reuse `MAX_REPO_FILE_BYTES` = 64_000 bound at read time for content).
   - Skill: `onion-architecture` (O4 — no fs in service), `security` (A05 path traversal), `fastify-best-practices`.
   - Done when: unit test for the guard (`.test.ts`) rejects the three schemes + a `resolve`-escape; an `.it.test.ts` walks a seeded clone fixture and asserts (a) only `.md` returned with size+mtime, (b) **no file-content read occurs during listing** (perf NFR — spy/instrument `readFile`).
   - Depends on: 4 · Owner · wave: A · wave 2

6. **Build the per-run assembly facade + pure budget/dedupe/truncate helpers.**
   - Package · layer: server · `context/service.ts` (application) + `context/helpers.ts` (pure).
   - Files: `server/src/modules/context/service.ts` (new), `server/src/modules/context/helpers.ts` (extend).
   - Change: `assembleContext(repo, paths): Promise<{ specs: string[]; read: SpecRead[] }>`. Pure helpers: dedupe by path keeping first occurrence (AC-22); truncate each body to 64_000 bytes (AC-28, reuse `MAX_REPO_FILE_BYTES`); estimate tokens `ceil(chars/4)` **using the same `approxTokens` heuristic as the client** (AC-16 — mirror `client/src/lib/domain/tokens.ts`); drop from the tail while total > 20_000 tokens (AC-29), marking dropped paths `status:'dropped'`; a path the reader returns `null` for → `status:'missing'`, excluded from `specs` (AC-25/26/27). Never throws — returns `{specs:[],read:[]}` on total failure (reliability NFR).
   - Skill: `onion-architecture` (impure→pure→impure; the reads are the reader port, the budgeting is pure).
   - Done when: `.test.ts` covers dedupe (AC-22), 64kB truncation (AC-28), tail-drop-to-budget with dropped paths recorded (AC-29/30), missing path recorded (AC-27), empty input → empty output (AC-25). No model call anywhere (AC-24 — there is no `llm` in this module).
   - Depends on: 5 · Owner · wave: A · wave 2

7. **Persist `context_files` on agents and skills; keep it out of versioning.**
   - Package · layer: server · `agents/{routes,service,repository,helpers}.ts`, `skills/{routes,service,repository}.ts`.
   - Files: `agents/routes.ts:46-57` (`UpdateAgentBody` + `CreateAgentBody` accept `context_files`), `agents/service.ts` + `repository.ts` (persist/return; set `contextFiles` in `update` **without** feeding `isConfigChange` — add a dedicated setter or set it in the `.set({})` outside the `configChanged` gate), `agents/helpers.ts:12-27` (map `context_files` into `toAgentDto`), `skills/routes.ts:39-45` (`UpdateSkillBody` + create accept `context_files`), `skills/service.ts`+`repository.ts`, and the skill DTO mapper.
   - Change: reorder is expressed as the full ordered `context_files` array (AC-12 — order is the array order). `evidence_files` precedent for an omittable stored array is `skills/routes.ts` (which omits it from `UpdateSkillBody` today — this feature *adds* `context_files` there).
   - Skill: `fastify-best-practices`, `zod`, `onion-architecture`.
   - Done when: `.it.test.ts`: attach to an agent persists only the path (AC-10) and returns it; attach to a skill (AC-11); reorder persists new order (AC-12); a `context_files` change leaves `agents.version` / `skills.version` unchanged (AC-13) and writes no `agent_versions` row.
   - Depends on: 3 (sync point) · Owner · wave: A · wave 2

8. **Wire the `context` module + reader port into the container.**
   - Package · layer: server · ring 4 (composition root) + `context/routes.ts`.
   - Files: `server/src/platform/container.ts` (add `contextReader` + `ContainerOverrides` entry), `server/src/adapters/mocks.ts` (`MockContextReader`), `server/src/modules/context/routes.ts` (new).
   - Change: `context/routes.ts` — `GET /repos/:id/context` → `service.list` → `SpecFile[]` (AC-1/3), `GET /repos/:id/context/file?path=` → guarded content read (AC-7/15 source). Transport-only. Container constructs the real `ContextReader` from the git adapter's `clonePathFor` + `config.contextRoots`.
   - Skill: `onion-architecture` (O3 port→override→mock).
   - Done when: `pnpm typecheck` passes; an `.it.test.ts` hits `GET /repos/:id/context` against a seeded clone (AC-1) and returns `[]` when no clone exists (AC-4).
   - Depends on: 5, 6 · Owner · wave: A · wave 2

9. **Add config field `contextRoots`.**
   - Package · layer: server · platform.
   - Files: `server/src/platform/config.ts:15-93`.
   - Change: `DEVDIGEST_CONTEXT_ROOTS: z.string().optional()` in `EnvSchema`; `contextRoots: string[]` on `AppConfig`, parsed by comma-split + trim + drop-empty, default `['specs/','docs/','insights/']` (AC-2). Normalize to trailing-slash-agnostic in the walk.
   - Skill: `zod`.
   - Done when: `.test.ts` asserts default roots and comma-split parsing (AC-2).
   - Depends on: 3 (sync point) · Owner · wave: A · wave 2 (independent of 4-8; group early)

### Wave 2 — client (owner B), parallel to A's wave 2.

10. **Project Context page + nav-less scaffold + hook.**
   - Package · layer: client · tier 4 route + tier 2 access.
   - Files: new `client/src/app/context/page.tsx` + `_components/ContextView/**`; `client/src/lib/hooks/core.ts` already has `useContextFiles` (`core.ts:128`) — add a `useContextFile(repoId, path)` query for content (new endpoint from step 8), key from `query-keys.ts`.
   - Change: list documents from `useContextFiles`, each labelled with its search root (AC-6); selecting one renders markdown via the `Markdown` primitive (`vendor/ui/primitives/Markdown.tsx`) (AC-7); empty state from `context.json` `empty.*` when the list is empty (AC-8). `page.tsx` thin (C3); all strings via `useTranslations("context")`.
   - Skill: `client-architecture`, `next-best-practices`, `react-best-practices`.
   - Done when: `cd client && pnpm typecheck` + `pnpm test` for the view; e2e flow for AC-6/AC-7 authored in step 13.
   - Depends on: 3 (sync point). Content preview needs step 8's endpoint — mock it in unit tests; e2e runs in wave 3.
   - Owner · wave: B · wave 2

11. **Agent Context tab + skill Project-context section (attach / reorder / filter / token total).**
   - Package · layer: client · tier 4 route-private.
   - Files: new `AgentEditor/_components/ContextTab/**`; wire into `AgentEditor.tsx:24` (`tab === "context"`) + `AgentEditor/constants.ts` TABS; new `SkillEditor/_components/ContextTab/**` wired into `SkillEditor.tsx:22-26` + its `constants.ts`; mutation hooks in `src/lib/hooks/`, keys in `query-keys.ts`.
   - Change: list documents (from `useContextFiles` for the PR-agnostic repo — see §7 risk 1), checkbox to attach (persists path only via the step-7 route, AC-10/11), drag/reorder persists array order (AC-12), filter field lists only paths containing the typed text (AC-14 — derived, not stored), preview opens the `Markdown` primitive (AC-15). Token total = sum of `approxTokens(bodyOrEstimate)` of **attached** docs (AC-16/17), recomputed on toggle with **no fetch** (AC-18 — derive from already-loaded sizes; do not re-request), marked over-budget when > 20_000 (AC-19). Every checkbox keyboard-reachable + attached-state non-colour (a11y NFRs).
   - Skill: `client-architecture` (C3/C9/C10/C14/C15), `react-best-practices` (derive-don't-store for total + filter).
   - Done when: `pnpm test` component tests cover AC-14, AC-16-19; typecheck passes.
   - Depends on: 3 (sync point), 7 (route shape — mock in unit tests, real in e2e wave 3).
   - Owner · wave: B · wave 2
   - Note on token estimate: the list returns `size` (bytes), so `approxTokens` needs char count. Use `ceil(size/4)` as the size-based estimate to match the server's byte-truncation-then-estimate; confirm the identical formula with A so the Context-tab number and the trace number cannot disagree (Inputs provenance). This is §7 risk 2.

12. **Render the widened `specs_read` in the trace (breaking-change fix).**
   - Package · layer: client · tier 4 route-private.
   - Files: `client/src/app/.../RunTraceDrawer/_components/TraceBody/TraceBody.tsx:39-51`, its `styles.ts`/`constants.ts` as needed.
   - Change: `specs_read` is now `{path,tokens,status}[]`. Render each row as path + token count + status; keep the existing `none` fallback for the empty array (AC-32, matching the error-path empty list). The `## Project context` prompt block already renders via `trace.prompt_assembly.specs` at `TraceBody.tsx:85-87` with label `t("trace.prompt.specs")` — confirm that label reads `Project context — attached specs (untrusted)` (AC-33); if not, adjust the message string only, not the component logic.
   - Skill: `client-architecture` (C10 — status/label strings through `useTranslations`, not literals; C9 styles).
   - Done when: `pnpm typecheck` (the `TraceBody.tsx:44` error from step 3 resolves); a `.test.tsx` renders a trace with `read`/`missing`/`dropped` rows.
   - Depends on: 3 (sync point) · Owner · wave: B · wave 2

### Wave 3 — integration (A) then nav + e2e (B). Serialized on wave-2 completion.

13. **Wire the run executor to the assembly; register the module + nav.**
   - Package · layer: server · `reviews/run-executor.ts` + `modules/index.ts`; client · `nav.ts`.
   - Files: `run-executor.ts:212-246` (build assembly for the agent's + enabled linked skills' `context_files` before `reviewPullRequest`, dedupe agent-first across skills — AC-20/21/22), `:228-232` (pass `...(specs.length ? { specs } : {})`), `:315-316` and `:491-492` (write the real `SpecRead[]` into `specs_read`; error path reports what was read before failure — AC-31/27); `modules/index.ts:1-43` (import + entry `context`); `client/src/vendor/ui/nav.ts:20-42` (add `context` item to `WORKSPACE`, `gKey`, `SHORTCUTS` entry — sanctioned vendor edit, §3).
   - Change: read enabled linked skills' paths via `agents.linkedSkills(agentId)` filtered on `skill.enabled` (AC-21, matching `buildSkillBodies` at `run-executor.ts:367`); best-effort — a reader failure degrades to no context, never fails the run (AC-26, reliability NFR).
   - Skill: `onion-architecture`, `client-architecture` (nav).
   - Done when: `cd server && pnpm typecheck` (all `specs_read` sites now well-typed) and `cd client && pnpm typecheck` both pass. `.it.test.ts`: run with attached docs reads them from the PR's clone (AC-20), reads enabled-skill docs (AC-21), dedupes agent-first (AC-22), an unreadable doc completes the run + traces `missing` (AC-26/27), zero model-call delta with vs without docs (AC-24 — assert `MockLLMProvider` call count unchanged).
   - Depends on: 8, 9, 6 (server); 10-12 (client nav consistency) · Owner · wave: A (server) + B (nav) · wave 3

14. **e2e flows.**
   - Package · layer: e2e.
   - Files: new `e2e/specs/*.flow.json`.
   - Change: AC-6 (page lists docs by root), AC-7/AC-15 (preview renders markdown), AC-32 (`Specs read` row lists docs), AC-33 (Prompt-assembly block shows verbatim text). Run against a freshly-seeded stack via `./scripts/e2e.sh`.
   - Skill: —
   - Done when: `./scripts/e2e.sh` green for the new flows.
   - Depends on: 13 · Owner · wave: B · wave 3

### Wave 4 — the experiment (manual).

15. **AC-34 manual verification.**
   - Attach a document stating an invariant to an agent; open a PR that violates it; run the review; confirm a finding names the document's path. Manual, model-in-the-loop — the only non-deterministic criterion. Needs a real provider key (`OPENROUTER_API_KEY`).
   - Done when: a finding cites the attached document path (AC-34).
   - Depends on: 13 · Owner · A or B · wave 4

### Waves

| Wave | Owner | Steps | Sync point |
|---|---|---|---|
| 1 | A | 1, 2, 3 | migration applied + `vendor/shared/` widened + client copy re-synced, all committed, before wave 2 starts. B pulls. |
| 2 | A: 4,5,6,7,8,9 ∥ B: 10,11,12 | — | server module compiles behind the port; client compiles against synced contracts. Both slices typecheck independently (server still errors at `run-executor` specs_read sites until step 13 — expected). Merge both before wave 3. |
| 3 | A: 13 (server) · B: 13 (nav), 14 | run-executor wired; **now** `cd server && pnpm typecheck` is fully clean. Full-stack e2e green. |
| 4 | A or B | 15 | manual sign-off |

**Merge story:** A and B work on the same feature branch (or a worktree each rebased on wave 1's commit). Wave 1 is committed by A and pulled by B before either starts wave 2 — this is the one hard handoff. A runs the final `cd server && pnpm typecheck` at the end of wave 3 (it is the wave where the last `specs_read` site lands); B runs `cd client && pnpm typecheck` after step 12. Do not run `pnpm typecheck` on server mid-wave-2 and treat the `run-executor` `specs_read` errors as a bug — they are expected until step 13.

## 6. Test strategy

| What | AC | Lane | File | Command |
|---|---|---|---|---|
| default roots + comma-split parse | AC-2 | server unit | `context/config or helpers .test.ts` | `pnpm exec vitest run --exclude '**/*.it.test.ts'` |
| path guard rejects `..`/`/`/`://` + resolve-escape | AC-5 | server unit | `context/helpers.test.ts` | `pnpm exec vitest run --exclude '**/*.it.test.ts'` |
| dedupe agent-first | AC-22 | server unit | `context/helpers.test.ts` | `--exclude '**/*.it.test.ts'` |
| untrusted wrap present in `## Project context` | AC-23 | server/engine unit | `reviewer-core` existing `prompt` test extended | `cd reviewer-core && npm test` |
| assembly issues no model call | AC-24 | server unit | `context/service.test.ts` | `--exclude '**/*.it.test.ts'` |
| section omitted when no readable doc | AC-25 | server unit | `context/service.test.ts` | `--exclude '**/*.it.test.ts'` |
| 64kB truncation | AC-28 | server unit | `context/helpers.test.ts` | `--exclude '**/*.it.test.ts'` |
| tail-drop to 20k budget + dropped recorded | AC-29, AC-30 | server unit | `context/service.test.ts` | `--exclude '**/*.it.test.ts'` |
| reader never throws → empty set | reliability NFR | server unit | `context/service.test.ts` | `--exclude '**/*.it.test.ts'` |
| list returns every `.md` recursively, path+size+mtime, no content read | AC-1, AC-3, perf NFR | server integration (Docker) | `context/reader.it.test.ts` | `pnpm exec vitest run .it.test` |
| no clone → empty list | AC-4 | server integration | `context/routes.it.test.ts` | `pnpm exec vitest run .it.test` |
| attach agent / skill persists path only | AC-10, AC-11 | server integration | `agents.it.test.ts`, `skills.it.test.ts` | `pnpm exec vitest run .it.test` |
| reorder persists order | AC-12 | server integration | `agents.it.test.ts` | `pnpm exec vitest run .it.test` |
| attach change leaves version unchanged, no version row | AC-13 | server integration | `agents.it.test.ts` | `pnpm exec vitest run .it.test` |
| run reads agent docs from PR clone | AC-20 | server integration | `run-executor.it.test.ts` | `pnpm exec vitest run .it.test` |
| run reads enabled-skill docs | AC-21 | server integration | `run-executor.it.test.ts` | `pnpm exec vitest run .it.test` |
| unreadable doc → run completes + missing traced | AC-26, AC-27 | server integration | `run-executor.it.test.ts` | `pnpm exec vitest run .it.test` |
| trace records path + token count per doc read | AC-31 | server integration | `run-executor.it.test.ts` | `pnpm exec vitest run .it.test` |
| `</untrusted>` escaped | security NFR | server/engine unit | existing `prompt.ts:32` test | `cd reviewer-core && npm test` |
| filter narrows to matching paths | AC-14 | client | `ContextTab.test.tsx` | `cd client && pnpm test` |
| token estimate chars/4 ⌈⌉ | AC-16 | client | `ContextTab.test.tsx` | `cd client && pnpm test` |
| total = sum of attached | AC-17 | client | `ContextTab.test.tsx` | `cd client && pnpm test` |
| toggle recomputes total, no fetch | AC-18, perf NFR | client | `ContextTab.test.tsx` | `cd client && pnpm test` |
| over-budget mark > 20k | AC-19 | client | `ContextTab.test.tsx` | `cd client && pnpm test` |
| empty state renders | AC-8 | client | `ContextView.test.tsx` | `cd client && pnpm test` |
| nav entry present in WORKSPACE | AC-9 | client | `ContextView.test.tsx` or nav test | `cd client && pnpm test` |
| `specs_read` rows render (read/missing/dropped) | AC-32 | client | `TraceBody.test.tsx` | `cd client && pnpm test` |
| page lists docs by root | AC-6 | e2e | `e2e/specs/*.flow.json` | `./scripts/e2e.sh` |
| preview renders markdown (page + tab) | AC-7, AC-15 | e2e | `e2e/specs/*.flow.json` | `./scripts/e2e.sh` |
| prompt-assembly block shows verbatim text | AC-33 | e2e | `e2e/specs/*.flow.json` | `./scripts/e2e.sh` |
| finding names attached doc path | AC-34 | manual | — | run a review with a real provider key |
| a11y: keyboard toggle + non-colour state | a11y NFR | manual | — | tab + greyscale pass over Context tab |

Typecheck: server `cd server && pnpm typecheck` (runs clean only after step 13 — wave 3) · client `cd client && pnpm typecheck` (clean after step 12 — wave 2) · reviewer-core `cd reviewer-core && npm run typecheck` (unchanged; no edits there).

## 7. Risks & open questions

| # | Question | Default if unanswered | Blocks step |
|---|---|---|---|
| 1 | The Context tab lists documents for a repo, but agents/skills are workspace-scoped with **no `repo_id`** (Inputs provenance; `agents.ts:10-12`). Which repo's document list does the tab show for selection? | Use the workspace's currently-active repo (the one the shell context holds) as the browse source; paths are stored bare and resolved per-run against the PR's repo (spec Non-goals). If no active repo, show the empty state. | 11 |
| 2 | The reader returns byte `size`, not char count. Client token estimate needs a number. | Use `ceil(size/4)` on the client (bytes≈chars for the mostly-ASCII markdown here) and `ceil(chars/4)` on the server after reading; confirm both call the same formula so the Context-tab number and trace number match (Inputs provenance). | 6, 11 |
| 3 | Truncation is "64,000 bytes" (AC-28) but token estimate is chars/4. On multibyte content, byte-truncation may split a codepoint. | Truncate on a byte boundary then decode leniently (drop a trailing partial codepoint), matching `MAX_REPO_FILE_BYTES` usage in octokit. Cosmetic only — the block is untrusted data. | 6 |
| 4 | `context/file` content endpoint (step 8) is new and not in the pre-declared `SpecFile` hook. Is a query param `?path=` acceptable, or should content ride on the list `SpecFile.content`? | Separate `GET /repos/:id/context/file?path=` (guarded) — keeps the list metadata-only (perf NFR) and content lazy. | 8, 10 |

Every question carries a default; the implementer is never blocked.

## 8. Acceptance criteria

- [ ] AC-1 — WHEN the client requests the project-context document list for a repository, the system shall return every `*.md` file found recursively beneath the configured search roots in that repository's local clone.
- [ ] AC-2 — The system shall read the project-context search roots from server configuration, defaulting to `specs/`, `docs/` and `insights/`.
- [ ] AC-3 — The system shall return each document's repository-relative path, byte size and last-modified time in the document list.
- [ ] AC-4 — IF a repository has no local clone on disk, THEN the system shall return an empty document list.
- [ ] AC-5 — IF a requested document path resolves outside the repository's clone directory, THEN the system shall reject the request without reading the filesystem.
- [ ] AC-6 — WHEN the user opens the Project Context page, the system shall list the documents returned by the reader, each labelled with its search root.
- [ ] AC-7 — WHEN the user selects a document on the Project Context page, the system shall render that document's markdown content.
- [ ] AC-8 — WHILE the reader returns no documents, the system shall render the Project Context empty state in place of the document list.
- [ ] AC-9 — The system shall show a Project Context entry in the left navigation's `WORKSPACE` group.
- [ ] AC-10 — WHEN the user attaches a document to an agent, the system shall persist only the document's repository-relative path.
- [ ] AC-11 — WHEN the user attaches a document to a skill, the system shall persist only the document's repository-relative path.
- [ ] AC-12 — WHEN the user reorders an agent's attached documents, the system shall persist the new order.
- [ ] AC-13 — WHEN the user changes an agent's or a skill's attached documents, the system shall leave that agent's or skill's version number unchanged.
- [ ] AC-14 — WHEN the user types in the Context tab's filter field, the system shall list only the documents whose repository-relative path contains the typed text.
- [ ] AC-15 — WHEN the user opens a document's preview from the Context tab, the system shall render that document's markdown content.
- [ ] AC-16 — The system shall estimate a document's token count as its character count divided by four, rounded up.
- [ ] AC-17 — The system shall display in the Context tab the sum of the estimated token counts of the currently attached documents.
- [ ] AC-18 — WHEN the user toggles a document's attachment checkbox, the system shall recompute the displayed token total without issuing a network request.
- [ ] AC-19 — WHILE the attached documents' estimated token total exceeds 20,000, the system shall mark the displayed token total as over budget.
- [ ] AC-20 — WHEN an agent run starts, the system shall read the contents of that agent's attached documents from the clone of the repository the pull request belongs to.
- [ ] AC-21 — WHEN an agent run starts, the system shall also read the documents attached to every enabled skill linked to that agent.
- [ ] AC-22 — The system shall deduplicate a run's documents by repository-relative path, retaining the first occurrence in the agent's own attachment order.
- [ ] AC-23 — The system shall place each document read for a run inside the prompt's `## Project context` section wrapped in an `<untrusted>` block.
- [ ] AC-24 — The system shall assemble a run's project context without issuing a model call.
- [ ] AC-25 — IF a run has no readable attached document, THEN the system shall omit the `## Project context` section from the prompt.
- [ ] AC-26 — IF an attached document cannot be read at run time, THEN the system shall continue the run with the documents it did read.
- [ ] AC-27 — IF an attached document cannot be read at run time, THEN the system shall record that path in the run trace as missing.
- [ ] AC-28 — IF a document exceeds 64,000 bytes, THEN the system shall truncate it to 64,000 bytes before placing it in the prompt.
- [ ] AC-29 — IF a run's documents exceed 20,000 estimated tokens in total, THEN the system shall drop documents from the end of the assembled order until the total is at or below 20,000.
- [ ] AC-30 — IF a document is dropped for exceeding the token budget, THEN the system shall record that path in the run trace as dropped.
- [ ] AC-31 — The system shall record in each run's trace the repository-relative path and estimated token count of every document read for that run.
- [ ] AC-32 — WHEN the user opens a run trace, the system shall list the documents read for that run in the `Specs read` configuration row.
- [ ] AC-33 — WHEN the user expands the Prompt assembly block labelled `Project context — attached specs (untrusted)`, the system shall display the verbatim text that the run sent in that block.
- [ ] AC-34 — WHEN a pull request violates an invariant stated in a document attached to the reviewing agent, the system shall produce a finding whose text names that document's path.

Every entry is quoted from the spec. Nothing is authored here.

## 9. Requirement review & recommendations

| # | Class | Finding | Recommendation | Status |
|---|---|---|---|---|
| 1 | gap | Design frame 4 orders `Project context` before `Repo skeleton`, but the engine renders `## Repo skeleton` first (`prompt.ts:52-53,142-145`). The spec's Non-goals already declares the frame wrong on this point. | No change — the spec resolved it. Superseded by the render order in AC-23 (context goes in `## Project context`, wherever the engine places it). Recorded here per the user's instruction to note frame-4 supersession. | not adopted — spec already decided; no action |
| 2 | gap | `specs_read` widens from `string[]` to objects, which **breaks** `TraceBody.tsx:44` (maps `sp` as a string). The spec's Handoff flags the contract widening but not this specific consumer. | Carried as an explicit step (step 12) with the breaking-change called out, and as the wave-2 typecheck gate. | adopted in this plan (steps 3, 12) |
| 3 | improvement | AC-16 (`chars/4`) and the reader's byte `size` disagree on multibyte content; the Inputs section wants the Context-tab number and the trace number to be identical. | Both sides compute from the same unit: client `ceil(size/4)` from the list, server `ceil(chars/4)` after read; agree the formula in wave 2 (§7 risk 2). For ASCII markdown they coincide. | adopted — §7 risk 2 sets the default |
| 4 | improvement | `AppConfig` has no `contextRoots`; the spec picks env `DEVDIGEST_CONTEXT_ROOTS`. Global, not per-repo (Inputs). | Comma-split env with the three defaults; a missing root contributes zero docs (edge-case table). | adopted in this plan (step 9) |
| 5 | improvement | The reader is I/O; putting `fs` in `context/service.ts` would violate O4. | A `ContextReader` port (step 4) keeps `run-executor` (a service path) off `node:fs` and gives every reader test a mock (O3). | adopted in this plan (steps 4, 5, 8) |
| 6 | gap | `nav.ts` is under `src/vendor/ui/` (do-not-touch), yet AC-9 requires a nav entry there. | Follow the Conventions-entry precedent (`nav.ts:34-38`): edit is sanctioned because no upstream exists and `ShellContext` has no extension point. Flag it for `architecture-reviewer` (§10) so the vendor edit is not read as a violation. | adopted in this plan (step 13) |
| 7 | improvement | `useReindexContext` (`core.ts:136`) and the `context.json` `reindex`/`chunks`/`kb`/`editor.*` strings are pre-declared but out of scope (Non-goals). | Leave them uncalled/unrendered; do not delete (removing pre-declared surface is churn and out of this feature's scope). | not adopted — deliberately untouched, per Non-goals |

`blocking` findings: none — all forks were resolved before planning (§7 carries only defaulted questions).

## 10. Post-implementation handoff

The first three are read-only, always run, and go out in one message — no ordering between them. `doc-writer` runs after their findings are closed. Tests are not here: the implementers wrote them with the code (every §6 row).

| Agent | Hand it | Watch for, in this change |
|---|---|---|
| `architecture-reviewer` | the diff, branch mode | (1) `context/service.ts` must not import `node:fs` — the walk lives behind the `ContextReader` port (O4); (2) `run-executor.ts` consumes `container.contextReader`, not a sibling module's repository (O7); (3) the `nav.ts` edit is a **sanctioned** vendor exception (§3, §9 #6) — do not flag it as a do-not-touch violation; (4) `context_files` must not appear in `isConfigChange`/`AgentVersionConfig` (AC-13). |
| `security-reviewer` | the diff, branch mode | The path guard is the whole security surface: step 5 must reject `..`/leading-`/`/`://` **and** assert `resolve(cloneDir, path)` containment **before** any FS call (AC-5), on **every** read (stored paths are replayed). Document text reaches the prompt only inside `wrapUntrusted('spec-N', …)` — confirm no keyword scanning of document text was added (reviewer-core invariant 5). |
| `plan-verifier` | **`docs/plans/2026-08-29-project-context.md`** + the working tree | §8 carries AC-1..AC-34 verbatim — it checks by number. §5 is the step list; confirm each AC maps to a step and a §6 lane. Note the deliberate mid-wave-2 server typecheck breakage (steps 2/3 → resolved at 13) so a red `pnpm typecheck` before wave 3 is not read as a failed plan. |
| `doc-writer` | *after the review findings are closed* — the shipped diff + "document the new endpoint, column, and config" | New route `GET /repos/:id/context` + `/context/file` → `docs/architecture.md` and `server/README.md` API map; new `context_files` columns → `server/docs/db-model.md`; new `DEVDIGEST_CONTEXT_ROOTS` → the env table in `server/README.md`. The `specs_read` shape change is trace-internal; note it in `docs/architecture.md` if the trace is documented there. |
