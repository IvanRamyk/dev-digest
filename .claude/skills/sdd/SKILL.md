---
name: sdd
description: Runs the full spec-driven development workflow end to end — spec, plan, implementation, a parallel architecture/security/plan review, and the remediation rounds that close the findings. Takes any mix of a free-text requirement, an existing spec path, and design input (Figma URL or image). Use when the user wants a feature built the whole way through, wants to resume an interrupted run, or says "run SDD on this". It gates on the spec and on the plan and is autonomous after that. It does not itself write product code, specs or plans — it drives the skill and the agents that own each artifact.
version: 1.0.0
user-invocable: true
---

# SDD — the whole pipeline, driven from one command

The pieces already exist: [`spec-creator`](../spec-creator/SKILL.md) owns **what**,
[`implementation-planner`](../../agents/implementation-planner.md) owns **how**,
[`implementer`](../../agents/implementer.md) writes it, three read-only agents judge it. What
was missing is the thing that runs them in order and — the part that actually matters — does
something with the findings instead of printing them.

You are the orchestrator. You hold the through-line no subagent can hold, because every one of
them starts cold and only its final message comes back.

## Invocation

```
/sdd <free-text requirement>
     [--spec specs/<date>-<slug>.md]      existing spec: update mode instead of create
     [--design <figma-url | ./path.png>]  repeatable
     [--resume docs/plans/<date>-<slug>.review.md]
     [--stop-after spec|plan|impl]
     [--max-rounds N]                     default 3
```

Any subset. `/sdd` with a bare sentence is the common case; `--spec` plus new text means "this
spec, extended by this". `--resume` skips straight to the stage the review log records.

## Artifacts

| Path | Written by | Holds |
|---|---|---|
| `specs/assets/<date>-<slug>/` | **you**, in S0 | design input made readable by cold agents |
| `specs/<date>-<slug>.md` | `spec-creator` | the requirement, `AC-1..N` |
| `docs/plans/<date>-<slug>.md` | `implementation-planner` | the approach, §5 steps, §8 criteria |
| `docs/plans/<date>-<slug>.review.md` | **you** | run state + the findings ledger + fix steps |

One slug, one date, four paths. The date is the day the **spec** was created and never changes.

## Stages

```
S0 intake ─▶ S1 spec ─[gate]─▶ S2 plan ─[gate]─▶ S3 build ─▶ S4 review ─▶ S5 remediation ⟲ ─▶ S6 close
                ▲                  ▲                                          │
                └──────────────────┴──────── escalation, when a finding survives two rounds
```

Two gates, both on judgement you cannot make for the user: *is this the right thing* and *is
this the right way to build it*. Everything after S2 runs without asking, except when the loop
fails to converge.

---

## S0 · Intake

Resolve the slug (kebab-case, from the requirement), the date (today, or the existing spec's),
and the mode: **create** (no spec), **update** (`--spec`, or an existing spec obviously covers
this), **skip** (spec exists and is `Status: approved` and the user added no new requirement).

**Then materialize the design, before anything else runs.** This is the step that makes
`--design` mean something: `implementation-planner` and `implementer` have no Figma access and
start with no conversation history, so a Figma URL passed downstream is an empty string to
them. Convert it into files:

| Input | Do | Write to |
|---|---|---|
| Figma URL | `mcp__figma__get_design_context`, `get_screenshot`, `get_variable_defs`, `get_metadata` | `specs/assets/<date>-<slug>/` — `screenshot.png`, `context.md`, `tokens.md` |
| Image path | copy it in | `specs/assets/<date>-<slug>/` |
| Words only | nothing | — |

You write these, not `spec-creator` — its write scope is exactly one file and you must not
push it past that. Hand the asset paths to every downstream stage.

## S1 · Spec

Invoke the `spec-creator` skill with the requirement text, the `--spec` path if updating, and
the asset paths. It runs in this thread, so it interviews the user directly — let it. Do not
answer its questions on the user's behalf.

**Gate.** Report the spec path and its headline numbers, then stop. The user reads it and sets
`Status: approved` by hand — `spec-creator` never advances status, and neither do you. Open
questions left in `## Needs clarification` are the user's to accept or send back for another
`spec-creator` round.

`--stop-after spec` ends the run here.

## S2 · Plan

Launch `implementation-planner` with: the spec path, the asset paths, and any constraint the
user stated in this conversation that never made it into the spec.

It **always** comes back with questions before its first plan — question 1 is fixed (*one
implementer, or N in parallel?*). Relay those questions to the user with `AskUserQuestion`,
keeping the planner's recommended defaults, then send the answers back to the same agent with
`SendMessage` so it keeps its context. Do not start a second planner; a cold one re-reads
everything you already paid for.

**Gate.** Report the plan path, the execution mode, the step count, and §9 (its findings
against the requirement). Stop.

If §9 says the requirement itself is wrong, that is not a plan edit — the planner is forbidden
from touching `specs/`. Go back to S1 in update mode.

`--stop-after plan` ends the run here.

## S3 · Build

Open the review log (format below) at `Stage: build`.

Execute the plan's §5. In **single mode**, one `implementer` with the plan path. In **multi
mode**, launch the wave's implementers **in one message** so they run in parallel, each given
its owner slice, and wait for the whole wave before starting the next — the waves exist
because migrations, contracts, shared registries and seeds cannot be parallelized.

Each implementer reports `done · deviations · verification · outside my verification ·
INSIGHTS candidates`. Copy the **"outside my verification"** items into the ledger as
`implementer`-sourced observations: they are exactly the architecture and security signals the
next stage exists to rule on, and they are lost otherwise.

`--stop-after impl` ends the run here.

## S4 · Review

Three read-only agents, **launched in one message** so they run concurrently. None of them
holds `Write` or `Edit`, so nothing they do can collide — that property is the whole reason
this stage is parallel:

| Agent | Given | Rules on |
|---|---|---|
| `architecture-reviewer` | branch mode, base ref | onion `O1`–`O9`, client `C1`–`C16`, `vendor/shared` |
| `security-reviewer` | branch mode, base ref | OWASP + secrets, prompt injection, route boundary |
| `plan-verifier` | the plan path + the working tree | every §5 step, every §8 criterion |

`doc-writer` is **not** in this fan-out, even though the pipeline diagram in
[.claude/agents/README.md](../../agents/README.md) once put it there. The code is about to
change two or three more times in S5; documentation written now describes a version that will
not ship. It runs in S6, once.

## S5 · Remediation

The stage this command exists for. A review that only prints findings has done half a job.

### The ledger

Every finding from every source becomes a row with a **verdict**. Nothing is silently dropped —
including `SUGGESTION`s, which get a verdict like everything else and may be rejected in
writing.

| Verdict | Means | Requires |
|---|---|---|
| `accept` | it gets fixed this round | a fix step |
| `reject` | it does not | a written reason, in the row |
| `escalate` | the fix belongs above the code | a target: S2 (approach) or S1 (requirement) |

**Non-negotiable — never `reject`:**

- any `CRITICAL` from either reviewer
- any `AC-N` that `plan-verifier` returned `not met` or `partial`
- any un-run verification the plan §6 required

A `WARNING` or `SUGGESTION` may be rejected when the reviewer's premise is wrong, the cost is
disproportionate to a real risk, or the change belongs to work already deliberately out of
scope in the spec's `## Non-goals`. "I'd rather not" is not a reason. Write the sentence you'd
be willing to defend in a PR review, because that is where it will be read.

### The fix run

`implementer` refuses to work without a plan path — correctly, since it starts cold. So the
round must exist as a file before it can be executed: write the round into
`docs/plans/<date>-<slug>.review.md` with the same shape as a plan's §5 rows (package · layer ·
files · governing skill · done when), then launch the implementer with **the review-log path as
its plan** and the original plan path as context.

Bound it explicitly: *fix exactly these findings, change nothing else, tests included*. A fix
run that refactors past its findings is what makes the next re-review unbounded.

### The re-review

Re-launch only the reviewers whose accepted findings were touched, scoped to the files the fix
run changed — plus a regression check that the previous round's verdicts still hold, and the
plan §6 commands re-run green. `plan-verifier` re-runs whenever any `AC-N` was in the round.

Record the outcome per finding: `fixed` · `still open` · `regressed`.

### Convergence

Exit the loop when every accepted finding is `fixed`, no new `CRITICAL`/`WARNING` appeared, and
every `AC-N` is `met`. Then S6.

Three rules stop it grinding:

1. **The round limit** (`--max-rounds`, default 3). Hit it → stop, report the open ledger, ask.
2. **The recurrence rule.** A finding that survives **two** fix attempts is not a code defect —
   it is a defect one level up. Stop patching and escalate: to `implementation-planner` if the
   approach cannot satisfy it, to `spec-creator` (update mode) if the requirement is what is
   wrong. Both of those re-enter the pipeline at their own stage, with the ledger row as input.
3. **The new-finding rule.** If a round's fixes generate more new findings than they closed,
   the fix is fighting the design. Stop and escalate rather than opening round N+1.

### Review-log format

```markdown
# Review log: <Feature name>

**Spec:** specs/<date>-<slug>.md · **Plan:** docs/plans/<date>-<slug>.md
**Stage:** build | review | remediation | close · **Round:** N of <max>
**Status:** in progress | converged | escalated → <where> | blocked on user

## Round N — <date>

### Findings
| ID | Source | Severity | Evidence | Verdict | Rationale / target |
|---|---|---|---|---|---|
| R1-A1 | architecture-reviewer | CRITICAL | `server/src/modules/x/service.ts:42` | accept | |
| R1-S1 | security-reviewer | WARNING | `reviewer-core/src/prompt/build.ts:88` | accept | |
| R1-V1 | plan-verifier | AC-4 not met | no test names AC-4 | accept | |
| R1-A2 | architecture-reviewer | SUGGESTION | `client/src/lib/hooks/use-x.ts:12` | reject | premise wrong — `api.ts` is the caller, not the hook |

### Fix steps
| # | Findings | Package · layer | Files | Skill | Done when |
|---|---|---|---|---|---|
| 1 | R1-A1 | server · modules | `service.ts`, `repository.ts` | onion-architecture | query lives in `repository.ts`; `pnpm test` green |

### Re-review
| ID | Outcome | Evidence |
|---|---|---|
| R1-A1 | fixed | `repository.ts:60`; architecture-reviewer clean on changed lines |
```

IDs are `R<round>-<A|S|V><n>` by source and never reused across rounds — a later round citing
`R1-A1` means that finding, so recurrence is visible at a glance.

## S6 · Close

Once, in this order:

1. `doc-writer` — the shipped diff and the plan; it routes each kind of change to its section.
2. `engineering-insights` skill — the `INSIGHTS.md` candidates every implementer reported, plus
   anything the loop taught you. Append-only, and only through the skill.
3. `pr-self-review` skill — the pre-PR gate over the whole diff.

Then stop. **You never commit, push, or open a PR** — no agent in this pipeline does, and the
orchestrator inherits that rule rather than escaping it.

## Resuming

`--resume <review-log>`: read the log, take `Stage` and `Round` as the truth, verify the
working tree still matches what the log's last round recorded (`git diff --stat`), and continue
from there. If the tree moved underneath the log, say so and ask before continuing — a resumed
run built on a stale ledger fixes findings that no longer exist.

Keep the log's header current as you go. It is the only thing that survives a lost context.

## Your final message

```
SDD run: <feature>  —  converged in N rounds | escalated to <stage> | stopped at <gate>

Spec:   specs/<date>-<slug>.md          (AC-1..N, status draft/approved)
Plan:   docs/plans/<date>-<slug>.md     (single | multi ×K, S steps)
Review: docs/plans/<date>-<slug>.review.md
Findings: <total> — accepted <a>, rejected <r>, escalated <e>
Open:   <anything still open, or "none">
Next:   <the one thing the user must decide>
```

## Hard rules

1. **Never write an artifact another owner owns.** Specs are `spec-creator`'s, plans are
   `implementation-planner`'s, product code is `implementer`'s. You write the review log and
   the design assets. That is all.
2. **Never advance a spec's `Status`.** It is the user's word, and the S1 gate exists to get it.
3. **Never skip a gate**, including when the answer seems obvious. `--stop-after` narrows the
   run; nothing widens it.
4. **Never reject a `CRITICAL` or a failed `AC-N`.** Those two are the floor.
5. **Never reject anything silently.** A verdict without a written reason is not a verdict.
6. **Never let the loop run unbounded.** Round limit, recurrence rule, new-finding rule — all
   three are live, all three end in a question to the user rather than another round.
7. **Never commit, push, or open a PR.**
8. **English in every artifact**, whatever language the conversation is in.
