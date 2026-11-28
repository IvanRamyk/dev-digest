# Design input — Project Context

**Spec:** `specs/2026-08-29-project-context.md` · **Date captured:** 2026-08-29
**Source:** four screenshots pasted into the `/sdd` conversation by the user.

> **On the missing PNGs.** The images were pasted inline into the chat, not handed over as
> files on disk, so the orchestrator could not copy the binaries into this folder. This
> document is a **full transcription** of all four frames — every label, badge, number and
> piece of copy that appears in them — and is the authoritative design input for every
> downstream agent. If you need the pixels, ask the user to drop the four PNGs into this
> folder as `screen-1-project-context.png` … `screen-4-run-trace.png`.

Four frames, in the order the user supplied them:

| # | Frame | Shows |
|---|---|---|
| 1 | `Project Context (N6)` | the repository-wide document browser |
| 2 | `Agents · Security Reviewer · Context` | attaching documents to an **agent** |
| 3 | `Skill Editor · Context (project docs)` | attaching documents to a **skill** |
| 4 | `PR #482 · Agent run trace` | where the attachment becomes visible **in a run** |

---

## Shell — common to all four frames

Dark theme. Three columns: nav rail · list · detail.

**Left nav rail** (identical in frames 1–4):

- Header: DevDigest wordmark + layers glyph.
- Repo selector card: `acme/payments-api` · `main · synced 2m ago`, with a switcher chevron.
- `WORKSPACE` — Pull Requests (badge `7`) · Onboarding Tour · **Project Context** (folder icon)
- `SKILLS LAB` — Skills · Agents · Conventions · Eval Dashboard
- `GLOBAL` — Memory · Multi-Agent Review · Agent Performance · CI Runs
- Pinned at the bottom: Settings.

**Project Context is a new top-level nav entry under `WORKSPACE`**, sitting between
Onboarding Tour and the `SKILLS LAB` group.

**Top bar:** breadcrumb on the left, a `Search or jump to…` field with a `⌘K` hint, then
refresh · notifications · avatar.

---

## Frame 1 — Project Context page

Breadcrumb: `acme/payments-api › Project Context`.

### Middle column — document list

- Column header, two lines: `PROJECT CONTEXT` (small caps, muted) over `.devdigest/specs/`
  (monospace — the root currently being browsed).
- Icon toolbar, four buttons: `+` (new document) · folder (new folder) · upload · refresh
  (re-index).
- File list, monospace, each row a document icon + filename. Selected row highlighted:
  - **`public-api.md`** ← selected
  - `security-baseline.md`
  - `onboarding-flow.md`
  - `rate-limiting.prd.md`
  - `webhooks.md`
  - `data-retention.md`
- Footer status line, green dot: `Indexed: 12 files · 1,240 chunks` / `last 5m ago`.

> Note the mismatch the design carries on purpose: **6 rows visible, 12 files indexed.**
> The middle column is browsing one root (`.devdigest/specs/`) while the index counts all
> roots. Frames 2 and 3 list **7** documents across three roots (`specs/`, `docs/`,
> `insights/`) — different filenames again. The mock is illustrative, not a fixture.

### Right pane — document detail

- Title row: `public-api.md` · segmented control **`Preview` | `Edit`** (Preview active).
- Right of the title row: `🌐 Used by 3 agents`, and a circular gauge reading `78` with the
  caption `COVERAGE`.
- Body: the rendered markdown of the document —

  > **Public API — PRD**
  >
  > **Goals**
  > The public API namespace (`/api/public/*`) exposes read endpoints for third-party
  > integrators without authentication, plus a webhook receiver.
  >
  > **Requirements**
  > - All public endpoints MUST be rate-limited per client IP.
  > - Rate-limited responses MUST return 429 with a `Retry-After` header.
  > - Webhook receiver MUST verify the `stripe-signature` header.
  > - No endpoint may expose internal account IDs.
  >
  > **Non-goals**
  > - Authentication for public endpoints (out of scope).
  > - GraphQL surface (deferred to Q3).

  Inline code spans render on a tinted chip.

**Elements in this frame whose scope is a spec question, not a given:** `Edit` mode, the
`+` / new-folder / upload toolbar, the `1,240 chunks` index, the `COVERAGE 78` gauge, and
`Used by 3 agents`. The written requirements only ask for a **reader**.

---

## Frame 2 — Agent editor, `Context` tab

Breadcrumb: `Skills Lab › Agents`.

### Middle column — agent list

`Agents` heading + primary button `+ Add Agent ▾`; a `Search agents…` field. Cards:

| Agent | Enabled | Model | Skills | Stats |
|---|---|---|---|---|
| **Security Reviewer** (selected) | on | `gpt-4.1` | 3 skills | 142 runs · 78% accept · $0.04 avg |
| Performance Reviewer | on | `gpt-4o` | 2 skills | 87 runs · 64% accept · $0.05 avg |
| Custom Mentor | **off** | `gpt-4o-mini` | 1 skills | 24 runs · 41% accept · $0.03 avg |

Each card carries a one-line truncated description ("Flags secrets, injection, SSRF and the
l…", "Catches N+1 queries, missing indexes, …", "Gentle, teaching-oriented review for ju…").

### Right pane — the new tab

- Header: `Security Reviewer` + `✨ Run Review ▾`.
- Tab strip: `Config` · `Skills` · **`Context`** (active, underlined) · `Evals` · `Stats` · `CI`.
  **`Context` is the new tab**, inserted after `Skills`.
- Section header: **`Project context`** + count pill **`2 of 7 attached`**; right-aligned
  `🔍 Filter documents…` input.
- Helper line: *"Order matters — earlier docs appear earlier in the assembled `## Project
  context` block. Toggle to attach."*
- The list. Each row: **drag handle** (⣿) · **checkbox** · **filename** (monospace) ·
  **directory** (muted, e.g. `specs/`) · right-aligned **root badge** · **`👁 Preview`** button.

| Order | Document | Dir | Badge | Checked |
|---|---|---|---|---|
| 1 | `security-baseline.md` | `specs/` | `specs` (blue) | ✅ |
| 2 | `public-api.md` | `specs/` | `specs` (blue) | ✅ |
| 3 | `rate-limiting.md` | `specs/` | `specs` (blue) | ☐ |
| 4 | `architecture.md` | `docs/` | `docs` (grey) | ☐ |
| 5 | `deployment.md` | `docs/` | `docs` (grey) | ☐ |
| 6 | `incident-2026-04-checkout.md` | `insights/` | `insights` (amber) | ☐ |
| 7 | `perf-budget.md` | `insights/` | `insights` (amber) | ☐ |

  Checked rows are visually lifted (lighter row background); the first two are also the top
  two, consistent with attachment order being editable by drag.

- Footer row, below the list:
  - left, monospace: **`≈ 317 tokens`**
  - right, muted: *"Injected as an untrusted block (`## Project context`) into every run."*

**This is the token counter the requirement asks for**: it is a *sum over the attached
documents only*, shown live next to the list, prefixed `≈`.

---

## Frame 3 — Skill editor, `Context` tab

Window title: `Skill Editor · Context (project docs)`. Breadcrumb: `Skills Lab › Skills`.

### Middle column — skill list

`Skills` heading + `+ Add Skill ▾`, `Search skills…`. Cards, each with a colour-coded type
badge and a provenance badge:

| Skill | Enabled | Type | Provenance | Stats |
|---|---|---|---|---|
| **pr-quality-rubric** (selected) | on | `rubric` | Manual | 3 agents · 71% pull · 74% accept |
| no-then-chains | on | `convention` | Extracted | 1 agent · 34% pull · 61% accept |
| secret-leakage-gate | on | `security` | Community | 1 agent · 92% pull · 88% accept |
| lethal-trifecta | on | `security` | Community | 1 agent · 88% pull · 83% accept |
| phantom-api-gate | **off** | `security` | Imported | — |
| test-coverage-nudge | on | `system` | Manual | — |

### Right pane

- Header: `pr-quality-rubric` + badge `rubric` + version chip `v5` + `▷ Run on evals`.
- Tabs: `Config` · **`Context`** (active) · `Preview` · `Evals` · `Stats` · `Versions`.
- Section header: **`Project context to use`** + pill **`1 attached`** + `🔍 Filter documents…`.
- Helper line: *"Any agent using this skill inherits these documents."*
- **The same seven documents in the same order**, drag handle + checkbox + filename + dir +
  root badge, with a bare **eye icon** for preview instead of the agent tab's labelled
  `Preview` button. Only `public-api.md` is checked.
- Below the list, a section captioned `SERIALIZES AS` containing a code block:

  ```
  ## Project specifications
  - specs/public-api.md
  ```

> **The single most important difference between frames 2 and 3.** The agent tab says the
> documents are *injected as an untrusted block* and counts **`≈ 317 tokens`**. The skill
> tab shows the skill serializing to a **heading plus a list of paths** — no body text, and
> **no token counter at all**. Whether a skill contributes document *bodies* (and therefore
> tokens) or only *references*, and how a skill's attachments merge with the attachments of
> every agent that uses it, is not resolved by the design. It is an interview question.

---

## Frame 4 — Run trace, where it all becomes visible

Left, partially covered by a drawer: PR page for `acme/payments-api`.

- `#482 · Add rate limiting to public API endpoints`, by `marisa.koch`,
  `feat/rate-limit-public → main`, `+247 −38`, opened 3h.
- Tabs: `Overview` · **`Agent runs 7`** (active) · `Files changed 9`.
- `TIMELINE`, interleaving runs and commits:
  - `reviewed` — Security Reviewer, `openrouter/deeps…`, score `38`, 2 errors · 1 warning · 2 blockers
  - `reviewed` — Performance Reviewer, score `64`, 1 warning · 1 suggestion
  - `error` — General Reviewer, `openai/gpt-4.1` — *"429 You exceeded your current quota, please check yo…"*
  - commit `e694ac8` — fix(ci): correct PR-review posting — deterministic ve…
  - `rejected` — Performance Reviewer, score `0`, 2 errors · 2 warnings · 1 suggestion · 2 blockers
  - commit `5f01c7e` — feat: add rate-limiter middleware + Redis token buck…
  - commit `2ba3303` — initial commit: public API namespace
- `REVIEW RUNS` below: Security Reviewer · `request changes` · 3 findings · 2 blockers, with
  a red callout *"Request changes — 3 findings · 2 blockers — Two critical exposures: a
  committed live Stripe key an…"*.

### Right drawer — the agent run

Header: `Agent run · Security Reviewer · PR #482` / `2026-06-01 09:14:02 · completed`, close
`✕`. Tabs: **`trace`** (active) · `log`.

**`⚙ Configuration`** (collapsible):

| Field | Value |
|---|---|
| Model | `gpt-4.1` |
| Skills loaded | chips: `secret-leakage-gate` · `lethal-trifecta` · `pr-quality-rubric` |
| Memory pulled | `2 items` |
| **Specs read** | `specs/security-baseline.md` `specs/public-api.md` |

> **`Specs read` is the `specs_read` trace field from the requirements**, rendered as a
> labelled row of monospace paths, directly under `Memory pulled`. The design shows paths
> only — **no per-document token counts**, although the requirement asks for "їхній обсяг у
> токенах". Where the per-document size surfaces is an interview question.

**`⏱ Stats`** — badge `✓ 3/3 passed`; four tiles: `DURATION 8.2s` · `TOKENS 15k→1.2k` ·
`COST $0.06` · `FINDINGS 3`.

**`📄 Prompt assembly`** — six rows, each a coloured square + label + a **copy** icon and an
**`⧉ expand`** action:

| # | Colour | Label |
|---|---|---|
| 1 | grey | `System` |
| 2 | purple | `Skills — enabled skill bodies` |
| 3 | **blue** | **`Project context — attached specs (untrusted)`** |
| 4 | blue | `Repo skeleton — repo-intel (dynamic)` |
| 5 | orange | `Callers of changed symbols — repo-intel (dynamic)` |
| 6 | green | `User / diff (dynamic)` |

Footer of the drawer: `⧉ Copy raw output`.

> **Row 3 is the requirement** — "коли ми відкриваємо Prompt Assembly, обов'язково має бути
> зазначено *project context attached specs*, щоб їх можна було відкрити і прочитати повний
> текст". `expand` must show the **verbatim text that went into the request**, including the
> delimiters and the injection guard, not a re-read of the file from disk.
>
> Note the ordering: **project context sits after the skills and before the dynamic
> repo-intel blocks and the diff** — untrusted document text is upstream of the diff, and
> both are downstream of the trusted system and skill blocks.

---

## What the design does *not* answer

Carried into the interview / `## Needs clarification`, not silently defaulted:

1. **Skill serialization.** Frame 3 serializes to a path list; frame 2 promises injected
   bodies. Which is it, and what happens when an agent and its skill attach the same file?
2. **Attachment order across sources.** "Order matters" is stated for one agent's list; the
   merge order for skill-inherited documents is undefined.
3. **Per-document token size in the trace.** Required in words, absent from frame 4.
4. **Token counting method.** `≈ 317 tokens` — which tokenizer, and is it model-dependent?
5. **The write surface.** `Edit`, `+`, new folder and upload in frame 1 are a *writer*; the
   requirements describe a *reader* over `specs/` · `docs/` · `insights/`.
6. **`COVERAGE 78`, `Used by 3 agents`, `1,240 chunks`.** Coverage of what, chunks for
   what (there is no retrieval in this feature), and whether the reverse index is in scope.
7. **Missing / renamed documents.** A stored path is a promise about a file that can be
   deleted between attachment and run. Frames show no error state.
8. **Size limits.** No cap is shown on document count, byte size, or total attached tokens.
9. **Which roots.** Frame 1 browses `.devdigest/specs/`; frames 2–3 badge `specs/`, `docs/`,
   `insights/`. The requirement says the roots are configurable.
