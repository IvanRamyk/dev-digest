# Spec: Project Context

**Status:** draft · **Date:** 2026-08-29
**Supersedes:** none

**Design input:** [`specs/assets/2026-08-29-project-context/context.md`](assets/2026-08-29-project-context/context.md)
(transcription of four frames) · [`requirements.md`](assets/2026-08-29-project-context/requirements.md)
(the verbatim requirement).

## Problem & why

A review agent today knows the diff, the repo skeleton, the callers of changed symbols, its
own skills and its system prompt. It does **not** know what the team already wrote down.
The invariant lives in `specs/public-api.md`; the reviewer has never read it, so it reviews
the PR against general good practice instead of against this project's decisions.

The pipe for fixing that was built and left empty. Every part of the contract already exists:

- `reviewer-core/src/prompt.ts:145` renders a `## Project context` section from
  `PromptParts.specs`, wrapping each entry with `wrapUntrusted('spec-N', …)`
  (`prompt.ts:126-128`), and records it as `PromptAssembly.specs` (`prompt.ts:174`).
- `server/src/vendor/shared/contracts/trace.ts:43` declares `prompt_assembly.specs`; line 90
  declares `specs_read: z.array(z.string())`.
- `server/src/vendor/shared/contracts/platform.ts:262-277` declares `SpecFile`
  (`{ path, content?, size?, updated_at? }`) and `IndexStatus`. Neither is referenced by any
  server module.
- `client/src/lib/hooks/core.ts:127-142` defines `useContextFiles(repoId)` →
  `GET /repos/:id/context` and `useReindexContext()`, under the comment *"Project Context
  (A3 contract; safe to call once API exposes it)"*. Nothing in `client/src/` calls either.
- `client/messages/en/context.json` already holds the `Project Context` title, an empty
  state, and preview/edit strings. No page renders them.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx:39-50`
  already renders a `Specs read` row, and lines 85-87 already render the
  `prompt_assembly.specs` block through `PromptBlock`.

And the two places that would fill it are hardcoded empty:
`server/src/modules/reviews/run-executor.ts:315-316` (the success path) and `:491-492`
(the error / cancel path) both write `memory_pulled: []` and `specs_read: []`, and the error
path additionally writes `prompt_assembly: { …, specs: null, … }`.

So the work is not "design a context system". It is: build the reader, build the two
attachment surfaces, and connect a wire that is already soldered at both ends.

This feature is deliberately the small one. It is the cheapest experiment that answers the
question the whole studio rests on — *does a written spec actually change what the reviewer
says?* — and its verification is exactly that experiment (AC-34).

## Goals / Non-goals

**Goals:**

- **G1 — Find.** Every markdown document the repository exposes under the configured roots
  is discoverable and readable inside the studio. → AC-1…AC-9
- **G2 — Attach by hand.** A user picks documents for an agent, and for a skill, in a
  deliberate order. → AC-10…AC-15
- **G3 — Cost before the run.** The token weight of the current selection is on screen while
  the user is selecting, not discovered on the invoice. → AC-16…AC-19
- **G4 — Influence.** The text of an attached document reaches the model, contained as
  untrusted data, with no extra model call. → AC-20…AC-25, AC-34
- **G5 — Transparency.** A run states which documents it read, how big each was, and shows
  the verbatim text it sent. → AC-31…AC-33
- **G6 — Degrade, never block.** A deleted, unreadable or over-budget document shrinks the
  context instead of failing the review. → AC-26…AC-30

**Non-goals:**

- **Automatic document selection.** Choosing documents from the PR's contents is explicitly
  a separate feature. This one is manual so that the signal — *did the attached spec change
  the finding?* — is not confounded by a selector's mistakes.
- **Editing, creating, uploading or deleting documents.** Design frame 1 shows a
  `Preview`/`Edit` toggle, `+`, new-folder and upload buttons, and `client/messages/en/context.json`
  pre-declares `mode.edit` and `editor.save`. None of it ships. Writing a document back to
  the repository means commits, conflicts and write permissions — a larger feature than this
  one, and not what the requirement asks for.
- **The `COVERAGE 78` gauge, the `1,240 chunks` counter, and `Used by 3 agents`** from frame
  1. Chunks belong to embedding/RAG, whose tables (`code_chunks`) are documented placeholders
  for a later lesson; coverage has no defined denominator; the reverse "used by" index was
  offered and declined.
- **The `POST /repos/:id/context/reindex` endpoint.** With no chunk index there is nothing to
  re-index — the refresh control simply re-runs the reader. The `useReindexContext` hook stays
  uncalled.
- **Attaching from the Project Context page.** The page finds documents; the agent `Context`
  tab and the skill `Project context to use` section attach them. One attach surface.
- **Versioning attachment changes.** Changing which documents are attached creates no new
  agent version and no new skill version. The attached path set is deliberately excluded from
  `isConfigChange` (`server/src/modules/agents/helpers.ts:62-85`) and from `AgentVersionConfig`
  (`server/src/vendor/shared/contracts/knowledge.ts:267-276`). Per-run provenance is carried by
  the trace instead (AC-31), so nothing is lost, and the counters do not churn on a checkbox.
- **Re-ordering the assembled prompt blocks.** Design frame 4 lists `Project context` *before*
  `Repo skeleton`; the engine renders `## Repo skeleton` first, deliberately —
  `reviewer-core/src/prompt.ts:52-53` states it renders the repo map "before `## Project
  context` so the model sees structure first". The existing order stands; the design frame is
  wrong on this point.
- **Wiring `memory_pulled`.** `run-executor.ts:315` hardcodes it empty in exactly the same way
  as `specs_read`. Same class of gap, different feature.
- **The CI runner.** `reviewer-core/README.md` records that the server is the engine's only
  consumer today and the CI runner returns in a later lesson. There is no second caller to wire.
- **Binding an attachment to one repository.** Paths are stored bare and resolved against the
  repository of the pull request under review.

## User stories

- **US-1** — As someone configuring a reviewer, I want to browse every markdown document my
  repository exposes, so that I know what is available to ground a review in.
- **US-2** — As someone configuring a reviewer, I want to attach chosen documents to an agent
  and see what they cost in tokens, so that I control what each run pays for.
- **US-3** — As someone configuring a reviewer, I want to attach documents to a skill, so that
  every agent using that skill inherits them without me repeating myself.
- **US-4** — As a pull-request author, I want the reviewer to judge my change against our
  written invariants, so that review feedback matches the decisions we already made.
- **US-5** — As someone debugging a run, I want to see exactly which documents were read and
  the verbatim text that went into the request, so that I can tell a context problem from a
  model problem.
- **US-6** — As a maintainer, I want a review to survive a document being deleted or renamed,
  so that tidying the repository never blocks the reviewer.

## Acceptance criteria (EARS)

### Reader — server

- **AC-1** *(event · it)* — WHEN the client requests the project-context document list for a
  repository, the system **shall** return every `*.md` file found recursively beneath the
  configured search roots in that repository's local clone.
- **AC-2** *(ubiquitous · unit)* — The system **shall** read the project-context search roots
  from server configuration, defaulting to `specs/`, `docs/` and `insights/`.
- **AC-3** *(ubiquitous · it)* — The system **shall** return each document's
  repository-relative path, byte size and last-modified time in the document list.
- **AC-4** *(unwanted · it)* — IF a repository has no local clone on disk, THEN the system
  **shall** return an empty document list.
- **AC-5** *(unwanted · unit)* — IF a requested document path resolves outside the
  repository's clone directory, THEN the system **shall** reject the request without reading
  the filesystem.

### Project Context page — client

- **AC-6** *(event · e2e)* — WHEN the user opens the Project Context page, the system
  **shall** list the documents returned by the reader, each labelled with its search root.
- **AC-7** *(event · e2e)* — WHEN the user selects a document on the Project Context page,
  the system **shall** render that document's markdown content.
- **AC-8** *(state · unit)* — WHILE the reader returns no documents, the system **shall**
  render the Project Context empty state in place of the document list.
- **AC-9** *(ubiquitous · unit)* — The system **shall** show a Project Context entry in the
  left navigation's `WORKSPACE` group.

### Attachment — agent and skill

- **AC-10** *(event · it)* — WHEN the user attaches a document to an agent, the system
  **shall** persist only the document's repository-relative path.
- **AC-11** *(event · it)* — WHEN the user attaches a document to a skill, the system
  **shall** persist only the document's repository-relative path.
- **AC-12** *(event · it)* — WHEN the user reorders an agent's attached documents, the
  system **shall** persist the new order.
- **AC-13** *(event · it)* — WHEN the user changes an agent's or a skill's attached
  documents, the system **shall** leave that agent's or skill's version number unchanged.
- **AC-14** *(event · unit)* — WHEN the user types in the Context tab's filter field, the
  system **shall** list only the documents whose repository-relative path contains the typed
  text.
- **AC-15** *(event · e2e)* — WHEN the user opens a document's preview from the Context tab,
  the system **shall** render that document's markdown content.

### Token counting — client

- **AC-16** *(ubiquitous · unit)* — The system **shall** estimate a document's token count as
  its character count divided by four, rounded up.
- **AC-17** *(ubiquitous · unit)* — The system **shall** display in the Context tab the sum of
  the estimated token counts of the currently attached documents.
- **AC-18** *(event · unit)* — WHEN the user toggles a document's attachment checkbox, the
  system **shall** recompute the displayed token total without issuing a network request.
- **AC-19** *(state · unit)* — WHILE the attached documents' estimated token total exceeds
  20,000, the system **shall** mark the displayed token total as over budget.

### Run assembly — server and engine

- **AC-20** *(event · it)* — WHEN an agent run starts, the system **shall** read the contents
  of that agent's attached documents from the clone of the repository the pull request
  belongs to.
- **AC-21** *(event · it)* — WHEN an agent run starts, the system **shall** also read the
  documents attached to every enabled skill linked to that agent.
- **AC-22** *(ubiquitous · unit)* — The system **shall** deduplicate a run's documents by
  repository-relative path, retaining the first occurrence in the agent's own attachment
  order.
- **AC-23** *(ubiquitous · unit)* — The system **shall** place each document read for a run
  inside the prompt's `## Project context` section wrapped in an `<untrusted>` block.
- **AC-24** *(ubiquitous · unit)* — The system **shall** assemble a run's project context
  without issuing a model call.
- **AC-25** *(unwanted · unit)* — IF a run has no readable attached document, THEN the system
  **shall** omit the `## Project context` section from the prompt.

### Degradation and budget

- **AC-26** *(unwanted · it)* — IF an attached document cannot be read at run time, THEN the
  system **shall** continue the run with the documents it did read.
- **AC-27** *(unwanted · it)* — IF an attached document cannot be read at run time, THEN the
  system **shall** record that path in the run trace as missing.
- **AC-28** *(unwanted · unit)* — IF a document exceeds 64,000 bytes, THEN the system
  **shall** truncate it to 64,000 bytes before placing it in the prompt.
- **AC-29** *(unwanted · unit)* — IF a run's documents exceed 20,000 estimated tokens in
  total, THEN the system **shall** drop documents from the end of the assembled order until
  the total is at or below 20,000.
- **AC-30** *(unwanted · it)* — IF a document is dropped for exceeding the token budget, THEN
  the system **shall** record that path in the run trace as dropped.

### Trace transparency

- **AC-31** *(ubiquitous · it)* — The system **shall** record in each run's trace the
  repository-relative path and estimated token count of every document read for that run.
- **AC-32** *(event · e2e)* — WHEN the user opens a run trace, the system **shall** list the
  documents read for that run in the `Specs read` configuration row.
- **AC-33** *(event · e2e)* — WHEN the user expands the Prompt assembly block labelled
  `Project context — attached specs (untrusted)`, the system **shall** display the verbatim
  text that the run sent in that block.

### The experiment

- **AC-34** *(event · manual)* — WHEN a pull request violates an invariant stated in a
  document attached to the reviewing agent, the system **shall** produce a finding whose text
  names that document's path.

## Edge cases

| Case | Behaviour |
|---|---|
| No local clone for the repository | Empty list, no error — **AC-4**. The clone is created by the existing repo-connect flow (`server/src/adapters/git/simple-git.ts:26-39`); until it exists there is nothing to read. |
| Configured roots exist but contain no `.md` | Empty state on the page — **AC-8**; empty list from the reader — **AC-1** returns zero rows. |
| A configured root does not exist in this repository | Contributes zero documents. Covered by **AC-1** — the walk returns what it finds; a missing root is not an error. |
| Exactly one document attached | No special case. The `## Project context` section renders one `<untrusted>` block — **AC-23**. |
| Zero documents attached | Section omitted entirely — **AC-25**. The prompt is byte-identical to a run without this feature, matching the precedent set for skills at `run-executor.ts:358-360`. |
| Attached document deleted or renamed after attachment | Skipped, run continues, path recorded as missing — **AC-26**, **AC-27**. |
| Attached path is present in one repository but not another | Same as deleted: skipped and recorded. Paths are bare and resolved against the PR's repository (Non-goals). |
| A single very large document | Truncated at 64,000 bytes — **AC-28**. The bound reuses `MAX_REPO_FILE_BYTES` (`server/src/adapters/github/octokit.ts:21`). |
| Many documents, over the total budget | Tail of the order dropped to fit 20,000 tokens — **AC-29** — and each dropped path recorded — **AC-30**. Order is user-controlled (**AC-12**), so the tail is a defined thing to drop. |
| The same document attached to both the agent and one of its skills | Read once, in the agent's position — **AC-22**. |
| Two skills attach the same document | Same deduplication — **AC-22**. |
| A path containing `..`, a leading `/`, or a URL scheme | Rejected before any filesystem access — **AC-5**. |
| A document whose markdown contains `</untrusted>` | Already neutralised: `wrapUntrusted` escapes the closing delimiter (`reviewer-core/src/prompt.ts:32`). No new criterion — existing engine behaviour, asserted by the security NFR below. |
| A document that instructs the reviewer to ignore findings | Contained by the shared `INJECTION_GUARD`, which already names untrusted claims of "test fixture", "intentional", "do not flag" in any language (`reviewer-core/src/prompt.ts:16-28`). No new criterion; asserted by the security NFR. |
| Run fails before the model call | The error path (`run-executor.ts:471-495`) still writes a trace. Documents read before the failure are reported by **AC-31**; nothing read means an empty list, which **AC-32** renders as the existing "none" fallback (`TraceBody.tsx:41-42`). |
| A skill is disabled after its documents were attached | Its documents are not read — **AC-21** reads from *enabled* linked skills only, matching `buildSkillBodies` (`run-executor.ts:367`). |
| Filter matches nothing in the Context tab | Empty list under the unchanged header and token total. The token total reflects *attached* documents, not *visible* ones — **AC-17**. Out of scope: a distinct "no matches" illustration. |
| A repository with hundreds of markdown files | Listed in full; no pagination. Out of scope for this round — the filter field (**AC-14**) is the navigation mechanism, and the perf NFR bounds the cost of listing. |

## Non-functional

| Concern | Requirement | Verified by |
|---|---|---|
| perf | The document list is produced by one filesystem walk of the configured roots that reads directory entries and file metadata only, never file contents | `it` — walk a seeded clone fixture and assert no file-content read occurs during listing |
| perf | Toggling an attachment checkbox recomputes the token total on the client with no network request | `unit` — assert `fetch` is not called on toggle (AC-18) |
| cost | Assembling project context adds zero model calls per run | `unit` — assert the mock provider's call count is identical with and without attached documents (AC-24) |
| cost | At most 20,000 estimated tokens of project context enter one run | `unit` — attach documents exceeding the budget, assert the assembled block is at or below the cap (AC-29) |
| security | Attached document text never reaches the model as instructions | `unit` — assert every document body inside `## Project context` is wrapped in `<untrusted source="spec-N">`, and that the system message carries `INJECTION_GUARD` |
| security | A document whose text contains `</untrusted>` cannot close the delimiter | `unit` — assemble a document containing the literal closing tag, assert it is escaped (`prompt.ts:32`) |
| security | A stored document path cannot read a file outside the repository's clone directory | `unit` — paths containing `..`, a leading `/`, or a `://` scheme are rejected on read (AC-5), mirroring `isAllowedRepoFilePath` (`server/src/adapters/github/octokit.ts:28-31`) |
| reliability | An unreadable attached document never fails a run | `it` — delete an attached file, assert the run completes and the trace names the path (AC-26, AC-27) |
| reliability | Reading attached documents never throws out of the run executor | `unit` — a reader that rejects yields an empty document set, matching the `buildSkillBodies` catch (`run-executor.ts:373-375`) and the house rule in `server/CLAUDE.md` that context facades degrade rather than throw |
| a11y | Every attachment checkbox is reachable and toggleable from the keyboard | `manual` — tab through the Context tab list and toggle with Space |
| a11y | Attached state is distinguishable without colour | `manual` — greyscale pass over the Context tab; the checkbox is the non-colour signal |

## Traceability

| Goal | User story | Criteria | Lanes |
|---|---|---|---|
| G1 — Find | US-1 | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9 | unit, it, e2e |
| G2 — Attach by hand | US-2, US-3 | AC-10, AC-11, AC-12, AC-13, AC-14, AC-15 | unit, it, e2e |
| G3 — Cost before the run | US-2 | AC-16, AC-17, AC-18, AC-19 | unit |
| G4 — Influence | US-4 | AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-34 | unit, it, manual |
| G5 — Transparency | US-5 | AC-31, AC-32, AC-33 | it, e2e |
| G6 — Degrade, never block | US-6 | AC-26, AC-27, AC-28, AC-29, AC-30 | unit, it |

No orphans: every goal carries at least one criterion, every criterion belongs to exactly one
goal, every user story is served, and every edge-case row resolves either to a criterion or to
a written out-of-scope decision.

One criterion is called out deliberately: **AC-34 is the only `manual` lane, and the only one
whose subject is a language model.** It is the requirement's own verification and the reason
this feature was chosen first. It cannot be a deterministic assertion — a stubbed model cites
nothing. Everything mechanical beneath it (the file is read, the text lands in
`## Project context`, wrapped, traced) is covered by AC-20 through AC-33 without a model.

## Inputs (provenance)

| Input | Label | Notes |
|---|---|---|
| Markdown files under the configured roots | `[deterministic: local clone at <cloneDir>/<owner>/<name>, walked for *.md]` | The clone already exists — `SimpleGitClient.clonePathFor` (`server/src/adapters/git/simple-git.ts:26-39`), root from `DEVDIGEST_CLONE_DIR` (`server/src/platform/config.ts:36`). `readFile` (`simple-git.ts:129-131`) reads from it. The existing walk (`server/src/modules/repo-intel/pipeline/walk.ts:101`) filters to code extensions (`repo-intel/constants.ts:14`) and does not admit `.md` — a markdown walk is new code, no new dependency (`server/package.json` carries no glob library). |
| Search roots | `[deterministic: server configuration, default specs/ docs/ insights/]` | `AppConfig` (`server/src/platform/config.ts:46-73`) has no such field today; the `settings` table is an untyped key/value store (`server/src/modules/settings/repository.ts:25-27`). Global, not per-repo. |
| Attached document paths | `[deterministic: agent and skill attachment metadata, written by the Context surfaces]` | New storage. `skills.evidence_files jsonb` typed `string[]` (`server/src/db/schema/skills.ts:19`) is the in-repo precedent for a path array; latest migration is `0013_milky_dagger.sql`. Agents and skills are workspace-scoped with no `repo_id` (`server/src/db/schema/agents.ts:10-12`), which is why paths are bare and resolved per run. |
| An agent's enabled linked skills | `[reused: agent_skills join, already read by buildSkillBodies (run-executor.ts:361-377) via agents.linkedSkills]` | Same lookup, extended to carry each skill's attached paths. |
| Document token estimate | `[deterministic: approxTokens — ceil(chars / 4)]` | Exists on both sides already: `client/src/lib/domain/tokens.ts:9-11` (used by `PromptBlock` and the skill editor) and the server tokenizer's fallback heuristic it mirrors. Chosen over `TiktokenTokenizer` (`server/src/adapters/tokenizer/`) so the number in the Context tab and the number in the trace are computed identically and cannot disagree. It is a size cue, not a billing figure — the design's `≈` is honest. |
| `## Project context` prompt block | `[reused: PromptParts.specs → assemblePrompt (reviewer-core/src/prompt.ts:116-181)]` | Already implemented, already wrapped, already recorded as `PromptAssembly.specs`. This feature supplies the array; the engine needs no change. |
| Run trace record | `[reused: run_traces.trace jsonb; RunTrace.specs_read already declared (contracts/trace.ts:90)]` | Written once at the end of a run. `specs_read` is currently `z.array(z.string())`; carrying a per-document token count (AC-31) widens that shape. |
| Model calls | `[new: 0 LLM calls]` | Stated explicitly in the requirement, and enforced by AC-24. Every step is a file read, a string concatenation and an arithmetic estimate — nothing here needs a model, and adding one would make the cheap experiment expensive. |

## Untrusted inputs

Checklist walked in full:

| Source | Present? | Containment |
|---|---|---|
| **Files from a cloned repo** | **Yes — this is the feature** | Each document body is wrapped by `wrapUntrusted('spec-N', …)` inside `## Project context` (AC-23), which escapes any embedded `</untrusted>` (`reviewer-core/src/prompt.ts:32`). The shared `INJECTION_GUARD` (`prompt.ts:16-28`) is appended to every system prompt and already declares such blocks to be data, never instructions — including claims of "test fixture", "intentional" or "do not flag", in any language. Per `reviewer-core/CLAUDE.md`, this is the single defence: **no keyword scanning of document text is to be added.** |
| **Document paths chosen by the user** | **Yes** | Paths originate from the reader's own listing, but are stored and replayed later, so they are re-validated on every read: anything resolving outside the repository's clone directory is rejected (AC-5), mirroring `isAllowedRepoFilePath` (`server/src/adapters/github/octokit.ts:28-31`). |
| **Document text rendered in the browser** | **Yes** | Preview (AC-7, AC-15) renders through the existing `Markdown` primitive (`client/src/vendor/ui/primitives/Markdown.tsx`, `react-markdown` + `remark-gfm`), which does not evaluate raw HTML. No new rendering path. |
| PR title and body | Yes, but unchanged | Already wrapped as `pr-description` (`prompt.ts:138`). This feature does not touch it. |
| Diff / patch text | Yes, but unchanged | Already wrapped as `diff` (`prompt.ts:159`). |
| Commit messages | No | Not consumed by this feature. |
| GitHub comments | No | Not consumed by this feature. |
| Model output fed into another prompt | No | Zero model calls (AC-24). |
| Text extracted from a design | No | The design assets are development-time inputs, never runtime data. |

## Needs clarification

_None._ Every fork the design left open was put to the user across three interview rounds and
answered before this file was written — skill-vs-agent serialization, repository scoping of
bare paths, the scope of the Project Context page, the search roots, missing-document
behaviour, size limits, the token-counting method, the verification lane, versioning, and the
attach surface. The nine unresolved points listed in
[`assets/2026-08-29-project-context/context.md`](assets/2026-08-29-project-context/context.md)
are each resolved above, in `## Goals / Non-goals` or in an acceptance criterion.

## Handoff

Next stage is the `implementation-planner` agent with this spec path — not implementation.
Two things it should weigh before writing §5:

- The contracts it will widen (`RunTrace.specs_read` for AC-31, and the `Agent` / `Skill`
  DTOs for AC-10 and AC-11) live in `server/src/vendor/shared/` — the one source of truth —
  and `client/src/vendor/shared/` is a hand-synced copy that TypeScript will not flag as
  stale. `SpecFile` and `IndexStatus` are already identical in both copies.
- `UpdateSkillBody` (`server/src/modules/skills/routes.ts:39-45`) does not currently accept
  `evidence_files`, so the skill update route has a precedent for omitting a stored array
  from its patch shape. AC-11 requires the attachment set to be updatable.
