# Specs

Two genres live here, and they are written at opposite ends of the work.

| Genre | Written | Answers | Naming |
|---|---|---|---|
| **Feature spec** | *before* implementation | what the system **shall** do | `<YYYY-MM-DD>-<slug>.md` |
| **Decision record** | *after* implementation | what we built and what it cost us | `<slug>.md` |

They are not interchangeable. A feature spec is testable and forward-looking:
acceptance criteria in EARS form, each bound to a test lane, plus the edge cases
and open questions found before anyone wrote code. A decision record is
retrospective: `Context → Decision → Consequences, stated deliberately →
Acceptance criteria`, and its value is in the consequences — the deliberate
trade-offs a later reader would otherwise re-litigate.

The dated filename tells them apart at a glance, and removes the need for a
number registry: a date plus a feature slug is already unique.

## Feature specs

Written by the [`spec-creator`](../.claude/skills/spec-creator/SKILL.md) skill —
invoke it with `/spec-creator`. It interviews you before writing, enforces EARS
on every criterion, and analyses the design for uncovered states, module
interactions and UX gaps.

| Date | Spec | Status |
|---|---|---|
| _(none yet)_ | | |

`Status` is `draft` when the skill writes it. Only a human moves it to `approved`
or `implemented`.

## Decision records

| Record | What it covers |
|---|---|
| [conventions.md](conventions.md) | Conventions Extractor — scan a repo for house rules, turn them into a Skill |
| [findings-by-severity.md](findings-by-severity.md) | Findings by Severity — how bad a PR is, in three numbers |
| [mcp-server.md](mcp-server.md) | MCP Server — DevDigest review tools over stdio |
| [run-cost-badge.md](run-cost-badge.md) | Run Cost Badge — what one agent review run cost |
| [skills.md](skills.md) | Skills for review agents — editable markdown rule-blocks |
| [smart-diff.md](smart-diff.md) | Smart Diff — reviewer-ordered PR diff |

These predate the feature-spec format and are **not** migrated to it. A feature
spec that supersedes a decision one of them records links to it with
`Supersedes:`.

## Design assets

`specs/assets/<YYYY-MM-DD>-<slug>/` holds the design a spec was written against —
a Figma frame exported to `screenshot.png`, its structure to `context.md`, its
tokens to `tokens.md`, or a plain image the user handed over.

The folder exists because everything downstream of the spec starts **cold and
without Figma access**: `implementation-planner` and `implementer` see a Figma URL
as an empty string. Whatever the design decides has to be a file in the repo by the
time the spec is written. The [`/sdd`](../.claude/skills/sdd/SKILL.md) skill writes
this folder in its intake stage — `spec-creator` never does, its write scope is
exactly one markdown file.

## Where a spec goes next

```
/spec-creator ──▶ specs/<date>-<slug>.md ──▶ implementation-planner ──▶ docs/plans/<date>-<slug>.md ──▶ implementer
                        AC-1..AC-N ──────────────────────────────────▶ plan §8 ─────────────────────▶ plan-verifier
                                                                                                             │
                              docs/plans/<date>-<slug>.review.md ◀── findings ledger + fix rounds ◀──────────┘
```

The `AC-N` identifiers are stable and never reused, so a plan, a PR description
or a test name can cite one and still mean the same thing a year later.

[`/sdd`](../.claude/skills/sdd/SKILL.md) runs that whole line in one command, and a
finding that survives two fix rounds comes back **here**, in `spec-creator` update
mode, whenever the requirement — not the code — is what was wrong.
