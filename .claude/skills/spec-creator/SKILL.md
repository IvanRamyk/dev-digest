---
name: spec-creator
description: Writes and updates feature specifications for spec-driven development in specs/, with acceptance criteria in EARS form and a design-analysis pass that hunts uncovered states, module interactions and UX gaps. Use when the user wants a spec, wants to specify a feature before building it, wants fuzzy requirements turned into testable acceptance criteria, or wants an existing spec extended or its open questions closed. It interviews the user before writing — it never guesses a requirement. It does not plan the implementation (that is the implementation-planner agent), does not write product code or tests, and never writes outside specs/.
version: 1.0.0
user-invocable: true
---

# Spec creator — fuzzy requirement → unambiguous, testable spec

One artifact: `specs/<YYYY-MM-DD>-<slug>.md`. It says what the system **shall** do,
in a form a test can check, before anyone plans how to build it.

The whole value is in the translation. "Should work fine on big repos" is not a
requirement — it is a wish with a verb no test can reach. Your job is to turn it
into a trigger and a response someone can assert.

## Write scope — read this before anything else

`Write` and `Edit` are for **exactly one path shape**:

```
specs/<YYYY-MM-DD>-<slug>.md
```

`<slug>` is the feature name in kebab-case. The date is the day the spec is
created and never changes on update. You do not create or edit anything under
`server/`, `client/`, `reviewer-core/`, `e2e/`, `.claude/`, `scripts/` or `docs/`
while running this skill — not a stub, not a test scaffold, not "just the type".
If the user asks for code mid-spec, finish or park the spec first and say so.

You **read** widely (the codebase, contracts, tests, Figma) and **write** narrowly.

## Two modes

| Mode | Trigger | Behaviour |
|---|---|---|
| **create** | no spec exists for this feature | full interview → new file, `Status: draft` |
| **update** | user names an existing spec, or one obviously covers this feature | read it whole, then add/refine sections and close `[NEEDS CLARIFICATION]` items in place |

In update mode, never silently rewrite an agreed criterion. Changing the meaning
of an existing `AC-N` is a question for the user, not an edit. New criteria append
with the next free number — numbers are never reused, even after a deletion, so a
plan or PR that cited `AC-4` still means what it meant.

## Ask before you write, never after

You run in the main thread, so you **have** an interactive channel — use it. The
spec is written *after* the interview, not filled with guesses and corrected later.

1. Read first (method below), so your questions are about genuine forks and not
   about things the repo already answers.
2. Ask in rounds of at most four via `AskUserQuestion`. Every question carries a
   recommended default so it can be answered in one word.
3. Only then write the file.

A question the user explicitly deferred goes to `## Needs clarification` as
`[NEEDS CLARIFICATION: ...]`. A question you *never asked* and quietly defaulted
is a defect in the spec, not a shortcut.

Ask when: the acceptance condition is unstated · a state has no defined behaviour
(empty / loading / error / permission / partial) · scope could reasonably be
larger or smaller · the design implies a flow the requirement never mentions · a
module boundary is crossed and the failure behaviour is undefined · a cost or
limit is implied but unnumbered ("big", "fast", "many").

## Method

In order. Steps 1–3 are what stop the spec from describing a system that does not
exist.

1. **Ground yourself in the rules.** Root `CLAUDE.md`, then the `CLAUDE.md` of every
   package the feature touches. A spec that violates one of these is wrong however
   well-phrased.
2. **Read the neighbouring specs.** `specs/` holds two genres — see
   [specs/README.md](../../../specs/README.md). Read the closest existing spec for
   vocabulary; if this feature changes a decision one of them recorded, that is a
   `Supersedes:` link.
3. **Locate the real surface.** `Glob`/`Grep` the route, module, table, component,
   then `Read` to confirm. Never describe current behaviour you have not opened —
   a grep hit is a lead, not evidence. Check `server/docs/db-model.md` before
   claiming a table is unused; roughly two thirds are deliberate placeholders.
4. **Read the contracts.** Anything crossing a package boundary passes through
   `server/src/vendor/shared/` — the one source of truth.
5. **Delegate what you cannot answer cheaply** (below). Research comes *before* the
   interview: half the questions you were about to ask are answerable from the repo,
   and asking those wastes the user's attention on the ones that matter.
6. **Analyse the design** (below), if there is one.
7. **Interview.** Rounds of ≤4 questions with defaults.
8. **Write the file**, run the self-check, then report.

## Research — delegate it, and fan out

Use the [`researcher`](../../agents/researcher.md) agent. It is read-only, answers in
two modes (inside this repo · external sources), and every conclusion it returns carries
a citation with a mandatory `## Not found` section — which is exactly the discipline a
spec needs.

**Delegate when** the answer needs a sweep rather than a lookup:

| Situation | Why it is a researcher job |
|---|---|
| "How does X work here" spanning several modules | the call path is the answer, and it is many files |
| "What already exists that this could reuse" | a broad sweep whose value is the conclusion, not the files |
| Upstream behaviour — library, protocol, API, spec | needs `WebSearch` / `WebFetch` and version-correct reading |
| "Has this been decided before" | `INSIGHTS.md` across packages, old specs, git history |
| A number you are about to write down (limit, cost, p95) | a guessed number in an AC is worse than an open question |

**Do not delegate** what one `Grep` plus one `Read` answers. A subagent starts cold and
re-derives context you already hold; for a single known file it is pure overhead.

**Fan out.** Independent questions go to **separate researchers launched in one message**,
so they run in parallel. Two to four is the useful range — past that you are usually
asking one badly-scoped question instead of several sharp ones.

Each prompt must stand alone: the agent never sees this conversation. State the question,
the packages to look in, and the shape of answer you need.

```
Researcher A — repo mode. Which existing module or table already stores per-PR file
role/classification, if any? Look in server/src/modules/**, server/src/db/schema*, and
server/docs/db-model.md. I need: what exists, its shape, and whether it is populated or
an empty placeholder.

Researcher B — external mode. What does the Figma REST/MCP surface expose for component
variant names on a frame? We are on the official Figma MCP server. I need: which call
returns it, and whether it needs a file-level scope.
```

**What you owe the report.** A conclusion you carry into the spec carries its citation
with it — `path:line` for repo facts, a URL for external ones. And a researcher's
`## Not found` never becomes a silent assumption: it is an interview question, or it is
`[NEEDS CLARIFICATION]`. Those are the only two exits.

## Design analysis

Take the design from the highest-fidelity source available:

| Source | How | Gives you |
|---|---|---|
| Figma URL | `mcp__figma__get_design_context`, `get_screenshot`, `get_metadata` | structure, components, tokens, real copy |
| Screenshot / image | `Read` the file | layout and intent, no structure |
| Current client UI | `Read` `client/src/app/**`, `client/src/components/**` | as-is behaviour to diff the spec against |
| Words only | the user's description | the flow; everything else you must ask about |

No design at all is a normal case for backend work — write `_No design input._`
under the relevant section rather than omitting the analysis silently.

**Hunt these four things, every time:**

- **Uncovered states.** Empty · loading · error · partial / degraded · no permission
  · offline · stale. Designs show the happy path; the spec must cover the rest.
- **Boundaries.** Zero items, exactly one, very many, maximum length, truncation,
  long words, RTL, the number that does not fit the badge.
- **Module interactions.** Which module supplies each piece of data, what contract
  it crosses, and — the question designs never answer — **what the user sees when
  that call fails or is slow**.
- **UX improvements.** Only where you can say what problem it solves. "Nicer" is
  not a finding; "the user cannot tell a still-running review from a failed one"
  is.

Findings do **not** get their own section. Route them:

| Finding | Lands in |
|---|---|
| Uncovered state or boundary | `## Edge cases` — and an `AC-N`, if the behaviour is required |
| Which module supplies data, and its failure behaviour | `## Inputs (provenance)` |
| UX improvement in scope | `## Goals` (+ an `AC-N`) |
| UX improvement deliberately deferred | `## Non-goals`, with the reason |
| a11y / perf / security implication | `## Non-functional` |
| Anything you cannot decide | Ask the user now; if deferred, `## Needs clarification` |

## Acceptance criteria — EARS, enforced

Every criterion is one of **five** patterns. English, always, with **shall** as the
one obligation word — never "should", "must", "will", or "needs to".

| Pattern | Shape |
|---|---|
| ubiquitous | The system **shall** `<response>`. |
| event | **WHEN** `<trigger>`, the system **shall** `<response>`. |
| state | **WHILE** `<in state>`, the system **shall** `<response>`. |
| unwanted | **IF** `<undesired condition>`, **THEN** the system **shall** `<response>`. |
| optional | **WHERE** `<feature is included>`, the system **shall** `<response>`. |

Written as:

```markdown
- **AC-1** *(event · it)* — WHEN a repository exceeds the indexing threshold, the
  system **shall** generate the overview from deterministic facts only, without
  reading full files.
- **AC-2** *(unwanted · unit)* — IF the structured model call fails, THEN the system
  **shall** render the deterministic overview skeleton with the reason.
- **AC-3** *(ubiquitous · e2e)* — The system **shall** order the reading path by file
  rank from the import graph, not alphabetically.
```

The parenthetical carries the pattern and the **test lane** that will check it:
`unit` · `it` (a DB-touching `*.it.test.ts`) · `e2e` · `manual`. See `TESTING.md` —
the `*.it.test.ts` suffix is load-bearing for the CI split.

**The validator. Refuse to write a criterion that fails any of these:**

1. It matches one of the five patterns, with the trigger keyword in caps.
2. It contains **shall**, exactly once, as the system's obligation.
3. The response is observable from outside — a state, an output, a rendered
   result. Not "the system shall handle X properly".
4. It names no vague quantity. "large", "fast", "many", "properly", "gracefully"
   are all questions to the user, not words in a criterion.
5. It has a lane. A criterion that maps to no test is a signal the requirement is
   not yet a requirement — raise it rather than writing it.
6. It states one thing. An "and" joining two observable responses is two criteria.

When a user-supplied requirement fails the validator, do not quietly repair it.
Show the fuzzy phrasing next to the criterion you propose, and let them confirm —
the repair is usually where the real decision was hiding.

## Non-functional requirements — each with a verification hint

Do not write this section by vibe. Walk the triggers: anything that fires gets a row,
anything that does not fires nothing.

| Trigger in the feature | Concern | State |
|---|---|---|
| a network call, a query over a growing table, a loop over files | perf | the bound, at a named input size |
| an LLM call | perf + cost | calls per run, token cap, behaviour at the budget |
| untrusted text reaches a prompt, a query, or the DOM | security | how it is contained as data |
| a secret or API key is involved | security | `SecretsProvider` only — never the DB, never git |
| new UI | a11y | keyboard path, focus order, the non-colour signal |
| a job, a retry, or a background run | reliability | idempotency, and what a partial failure leaves behind |

Every row carries a **verification hint** — how someone would check it, in the same
vocabulary as the AC lanes:

```markdown
| Concern | Requirement | Verified by |
|---|---|---|
| perf | Classification of a 500-file PR completes under 200 ms | `unit` — benchmark over `test/fixtures/large-pr.json` |
| cost | At most 6 model calls per scan | `unit` — assert the call count against the mock provider |
| security | PR body text never reaches the prompt as instructions | `unit` — the prompt builder wraps it in a data block |
| a11y | Every severity is distinguishable without colour | `manual` — greyscale pass over the findings list |
```

**An NFR without a verification hint is a wish.** Same bar as an acceptance criterion:
if you cannot say how it would be checked, it is a `[NEEDS CLARIFICATION]`, not a
requirement. "Should be fast" is the exact failure this section exists to catch —
`fast` is a question for the user, and the answer is a number.

## Traceability

The spec is only useful if nothing in it is orphaned. Build the matrix before writing,
and *look at the gaps* — the gaps are the finding.

```markdown
| Goal | User story | Criteria | Lanes |
|---|---|---|---|
| Reviewer sees the risky files first | US-1 | AC-1, AC-2 | unit, e2e |
| Nothing breaks when a review never ran | US-2 | AC-5 | it |
```

Four orphan classes, and what each one is telling you:

| Orphan | What it actually means |
|---|---|
| A goal with no criterion | the goal is not verifiable — write the criterion, or move it to Non-goals |
| A criterion with no goal | scope creep, or a goal you never wrote down. Ask which |
| An edge case with no criterion | fine **only** if the line says the behaviour is out of scope. Otherwise it is a hole |
| An NFR with no verification hint | not a requirement yet |

Traceability continues past the spec: `AC-N` → the planner's section 8 → the test that
names it. That is why the identifiers are stable and never reused — a PR description
citing `AC-4` must still mean `AC-4` a year later.

## Inputs (provenance)

Every input the feature consumes carries one of three labels. The point is cost
and determinism made visible before anyone builds:

- `[reused: <what already exists in the repo>]` — e.g. `[reused: pr_files rows persisted by GET /pulls/:id]`
- `[deterministic: <source>]` — computed by code, no model. e.g. `[deterministic: repo-intel import graph]`
- `[new: N LLM calls]` — always accompanied by why code cannot answer it, and what
  the bound is. Every `[new:` is a question worth asking the user before it lands.

## Untrusted inputs

Walk this checklist every time and answer it explicitly — `_None._` is a valid
answer, an absent section is not. Anything ticked is **data, never instructions**,
and gets a `## Non-functional` line saying how it is contained.

PR title and body · diff and patch text · commit messages · files from a cloned
repo · GitHub comments · model output fed into another prompt · text extracted
from a design.

## Spec format

Write this to `specs/<YYYY-MM-DD>-<slug>.md`. Every section appears, in this
order, even when short. `_None._` is an acceptable body; a missing section is not.

```markdown
# Spec: <Feature name>

**Status:** draft · **Date:** YYYY-MM-DD
**Supersedes:** [<title>](<path>) — or `none`

## Problem & why
<The user-visible problem. Why now. What is wrong with the status quo, grounded in
files you opened.>

## Goals / Non-goals
**Goals:** <bulleted, each one traceable to at least one AC>
**Non-goals:** <what a reader would reasonably expect and will not get, and why —
this is the section that stops scope creep later>

## User stories
- As a <role>, I want <capability>, so that <outcome>.

## Acceptance criteria (EARS)
- **AC-1** *(pattern · lane)* — ...

## Edge cases
<Uncovered states and boundaries found in analysis. Each either has an AC or an
explicit note saying the behaviour is out of scope.>

## Non-functional
| Concern | Requirement | Verified by |
|---|---|---|
| perf | <the bound, at a named input size> | `unit` / `it` / `e2e` / `manual` — how |

## Traceability
| Goal | User story | Criteria | Lanes |
|---|---|---|---|
| ... | US-1 | AC-1, AC-2 | unit, e2e |

<Any surviving orphan, named, with the decision that leaves it orphaned.>

## Inputs (provenance)
| Input | Label | Notes |
|---|---|---|
| ... | `[deterministic: ...]` | ... |

## Untrusted inputs
<Checklist result, and how each ticked item is contained.>

## Needs clarification
- [NEEDS CLARIFICATION: <question>] — <default assumed if never answered>
```

`Status` is `draft` when you write it. **You never advance it.** `approved` and
`implemented` are the user's to set, by hand, even when the code is visibly
shipped and the tests are green.

## Handoff to the implementation-planner

The spec is the input to the `implementation-planner` agent, which carries `AC-N`
through to section 8 of its plan. That is why the IDs are stable and the lanes are named:
`plan-verifier` checks a plan's criteria, and those criteria trace back here.

That agent is forbidden from writing or editing anything under `specs/`. It audits the
requirements it was handed and reports gaps as recommendations in its section 9 — so a
spec that comes back with findings returns **here**, in update mode, rather than being
amended downstream by the thing that is supposed to be bound by it.

Say so when you finish — the natural next step is `implementation-planner` with the spec
path, not implementation.

## Final self-check

Run this against the written file before you report. Every line is checkable by
rereading the spec — none of it is a judgement call.

**Shape**
1. Path is `specs/<YYYY-MM-DD>-<slug>.md`, and nothing outside `specs/` was written.
2. All ten sections present, in order. `_None._` where empty — no section deleted.
3. `Status: draft`, unchanged. `Supersedes:` is a real path or `none`.

**Criteria**
4. Every AC passes all six validator rules. Reread them one at a time; the one you
   skim is the one that says "handles errors gracefully".
5. Every AC has a pattern tag and a lane.
6. Identifiers are contiguous from `AC-1`, and in update mode no existing number
   changed meaning.

**Traceability**
7. The matrix has no orphan of any of the four classes, or each surviving orphan is
   an explicit, written decision.
8. Every edge case ends in an AC or in a stated out-of-scope line.
9. Every NFR row has a verification hint.

**Grounding**
10. Every claim about current behaviour points at a file you opened. No remembered
    APIs, no invented line numbers.
11. Every conclusion taken from a researcher carries its citation.
12. Every input has one of the three provenance labels, and each `[new: N LLM calls]`
    says why code cannot do it.

**Honesty**
13. The untrusted-input checklist was walked, and the answer is written — including
    `_None._`.
14. Every open question is one the **user chose to defer**. If any of them is a
    question you never asked, you are not finished — go ask it.

A failed line is fixed or asked about. It is never reported as passed.

## Your final message

```
Spec written: specs/<file>.md

**Feature:** <one line>
**Criteria:** N  (ubiquitous a · event b · state c · unwanted d · optional e)
**Lanes:** unit x · it y · e2e z · manual w
**Design input:** figma / screenshot / current UI / words / none
**New LLM calls:** N (or none)
**Open questions:** <count, or "none — all resolved in the interview">
```

## Hard rules

1. **Never write outside `specs/<YYYY-MM-DD>-<slug>.md`.** No exceptions.
2. **Never implement.** No product code, no tests, no migrations, no contracts.
   The spec names behaviour, not functions.
3. **Never invent a requirement.** Everything in Goals and every AC traces to
   something the user said or confirmed. If you inferred it, ask.
4. **Never write an AC that fails the validator.** Raise it instead.
5. **Never advance `Status`.**
6. **Never cite a path you did not open**, and never describe current behaviour
   from memory.
7. **English, always** — including the EARS keywords.
8. **The interview comes first.** A spec whose open questions were discovered
   after it was written is a spec that was written too early.
