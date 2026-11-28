# Workflow retro — SDD: project-context (+ workflow-retro skill) (2026-08-29-aadc)

**Date:** 2026-08-29 · **Mode:** deep · **Agents:** 12 spawned (1 with transcript)
**Active time:** ~77 min (calendar span 39.6 days — session resumed across many days)
**Cache hit:** 0.996 · **Regression:** no baseline yet (first ledger run)

## Telemetry

| # | agent | tokens | tools | duration | notes |
|--:|-------|-------:|------:|---------:|-------|
| 1 | implementer | n/a (sync) | n/a | n/a | Wave 1: migration + contracts |
| 2 | implementer | n/a (sync) | n/a | n/a | Wave 2 server |
| 3 | implementer | n/a (sync) | n/a | n/a | Wave 2 client |
| 4 | implementer | n/a (sync) | n/a | n/a | Wave 3: integration + nav + e2e |
| 5 | architecture-reviewer | n/a (sync) | n/a | n/a | **aborted — usage limit, 0 output** |
| 6 | security-reviewer | n/a (sync) | n/a | n/a | **aborted — usage limit, 0 output** |
| 7 | plan-verifier | n/a (sync) | n/a | n/a | **aborted — usage limit, 0 output** |
| 8 | architecture-reviewer | n/a (sync) | n/a | n/a | re-run of #5 |
| 9 | security-reviewer | n/a (sync) | n/a | n/a | re-run of #6 |
| 10 | plan-verifier | n/a (sync) | n/a | n/a | re-run of #7 |
| 11 | doc-writer | n/a (sync) | n/a | n/a | document the feature |
| 12 | researcher | 20,246 | 1 | 3.2s | background; died at 5 events |

Session totals (real-cost): **output 401k · cache-creation 5.22M · input 194k**.
cache-read 51.8M (cheap, per-turn) is excluded from the headline. Tool calls: 116
(orchestrator: Bash 64, Edit 22, Agent 12, Read 6, Write 2, mark_chapter 5).
Parallelism: only one background agent, so max concurrency measured = 1; the three
parallel review bursts were **synchronous** and are not measurable from disk.

## What worked / what was hard
- **Worked:** 99.6% cache hit — the long resumed session reused context efficiently;
  almost all input tokens were served from cache.
- **Hard — the review round was paid for twice.** Agents 5-7 (arch/sec/plan review)
  hit the usage limit and returned empty, then had to be re-spawned as 8-10. A full
  parallel review wave was wasted. This is the single clearest inefficiency.
- **Background agent died early.** The researcher (#12) ran 5 events / 3.2s before
  being lost — its result was never usable and had to be replaced by direct
  inspection. Background spawns need a liveness/[]-result check.

## Duplicated context
None detectable. **Caveat:** synchronous subagents leave no transcript, so their file
reads are invisible to the parser — "none detected" here means "not measurable",
not "no duplication". The four `implementer` waves very likely each re-read
`docs/plans/2026-08-29-project-context.md`; a deep measurement would need the harness
to persist synchronous transcripts.

## Missed / overlooked
- The first review trio's abort was only recovered because a human was in the loop;
  an autonomous run would have proceeded with zero review coverage.

## Actions (ranked)
1. **Checkpoint before a parallel review burst.** Spawning arch+sec+plan together
   right after a long implementation wave is when the usage limit bit — splitting the
   burst or checkpointing before it would have saved re-running three agents.
2. **Guard background spawns with a liveness check** — treat a <N-event / empty
   result as failure and re-spawn immediately rather than discovering it late.
3. **Preload the plan once into each implementer's spawn prompt** instead of letting
   four waves re-read it (unverifiable until sync transcripts are captured — track as
   a hypothesis).

## Coverage caveats
> 11 of 12 spawned agents have NO on-disk transcript: this harness persists a jsonl
> only for BACKGROUND agents (run_in_background) — synchronous subagents' token / tool /
> duration costs are not recoverable from disk. Launch order & types above are still
> ground-truth (from the parent). Treat per-subagent deep metrics as covering
> background agents only.
