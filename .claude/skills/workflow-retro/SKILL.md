---
name: workflow-retro
description: Runs an efficiency retrospective on a completed multi-agent run (any session that spawned ≥2 subagents — SDD pipeline or ad-hoc). Reads the session telemetry from disk, attributes tokens / cache / tool-calls / duration / parallelism per agent and per stage, surfaces qualitative insights (what was hard/easy, duplicated context, missed work, handoff quality), and emits concrete process fixes plus a trend line in a ledger. Use after a workflow with several subagents, when the user asks "how did that run go", "retro this", "where did the tokens go", "how do we make the pipeline cheaper/faster", or runs /workflow-retro. Not for judging feature correctness or code quality (that is the reviewers) and not for cost in dollars — process efficiency only.
version: 1.0.0
user-invocable: true
---

# workflow-retro — efficiency retro for a multi-agent run

A retro on **how the run worked**, not whether the feature is correct. It answers:
where did the tokens go, how many agents ran and in what order, what did each one
find hard or easy, what context was duplicated, what was missed, and what to change
next time. Output is a per-run report plus one trend line in `docs/retros/ledger.md`.

Scope: **any session that spawned ≥2 subagents** (the SDD pipeline is the common
case, but ad-hoc multi-agent sessions count too). Out of scope: feature correctness,
code quality, and dollar cost — raw token telemetry only.

## The one hard fact this skill exists for

A parent agent's own `usage` does **not** include a spawned subagent's tokens —
subagents run in separate transcripts. Summing only the parent undercounts a
multi-agent run, sometimes massively. So the default is **`deep` mode**: read the
transcripts on disk, not just what's in context.

On-disk layout (Claude Code, verified 2026-10-08):
- parent: `~/.claude/projects/<slug>/<sessionId>.jsonl`
- subagents: `~/.claude/projects/<slug>/<sessionId>/subagents/agent-<agentId>.jsonl` (any depth)

**Known limitation — be honest about it in the report:** this harness persists a
transcript only for **background** agents (`run_in_background`). Synchronous
subagents leave no jsonl, so their per-agent token/tool/duration costs are not
recoverable from disk. Their **launch order, type, and count are still ground-truth**
(scraped from the parent's `Agent`/`Task` tool-use blocks). The parser flags this
gap in `notes`; carry it into the report verbatim — never present partial deep
coverage as complete.

## Run it

```bash
python3 .claude/skills/workflow-retro/parse_session.py \
  [--session <path to parent .jsonl>] \   # default: current cwd's newest session
  [--light] \                             # parent only, fast, approximate (skip disk)
  [--ledger docs/retros/ledger.md] \      # for the regression flag
  [--regress-threshold 0.30]
```

It prints ONE JSON object. Default is deep. Use `--light` only when the user asks
for a quick-and-approximate read or the disk transcripts are unavailable — and then
say so in the report. If the parser prints `{"error": ...}`, no session was found;
tell the user and stop (don't invent numbers).

### What the JSON gives you
- `session`: total_tokens, token breakdown, `cache_hit_ratio`, tool_total,
  `agents_spawned` vs `agents_with_transcript`, `active_wall_clock_s` (idle gaps
  removed — the meaningful duration), `calendar_span_s` (context), errors.
- `launch_order`: ground-truth ordered list of every spawned agent (type,
  description, background?) — even the ones with no transcript.
- `subagents`: per-agent deep metrics for the agents that DO have a transcript.
- `parallelism`: max_concurrency + wall-clock-vs-summed over background subagents.
- `main_thread`: the orchestrator's own tokens/tools/duration.
- `duplicated_context`: files touched by ≥2 agents (dedupe candidates).
- `regression`: current total vs the ledger's trailing median (see below).
- `retro_id`, `date`, `notes`.

## Turn the JSON into the report

Write `docs/retros/<date>-<short-slug>.md` (mkdir -p first). Use the template below.
Three analysis passes on top of the raw numbers:

**1. Quantitative read.** Headline the useful figures, not the misleading ones:
- Lead with `output_tokens` + `cache_creation_input_tokens` + `input_tokens` (the
  real drivers) and `cache_hit_ratio`. Note that `cache_read` sums per-turn and is
  cheap — don't headline the raw `total_tokens` without this caveat.
- Per-stage/per-agent table from `launch_order` + `subagents` (order · type ·
  tokens · tools · duration — "n/a (sync, no transcript)" where absent).
- `active_wall_clock_s` as the duration; mention `calendar_span_s` only if the
  session was resumed across days.
- Parallelism: were independent agents run serially (a speedup left on the table)
  or was concurrency too high for the work?

**2. Qualitative insights** (infer from telemetry — cite the signal, never transcript text):
- *hard vs easy*: high `errors`, long tool loops, many Bash retries, or an agent
  re-reading the same file repeatedly = friction; few tools + clean finish = easy.
- *duplicated context*: every entry in `duplicated_context` — name the file and the
  agents that each independently read it.
- *missed / overlooked*: a reviewer that returned nothing while peers found issues,
  a stage skipped, a background agent that died early (few events) — e.g. in the
  reference run the researcher aborted at 5 events.
- *handoff quality*: did a downstream agent re-derive what an upstream one already
  produced (same files re-read across a handoff boundary)?

**3. Concrete action-fixes** — a short ranked list, each tied to evidence:
- remove duplicated context — "preload `<file>` once; 4 agents each re-read it".
- preload a shared file into the spawn prompt instead of N re-reads.
- split an overloaded role — one agent burning disproportionate tokens/tools.
- tune concurrency — raise it for independent serial agents, or lower it if
  contention/flakiness showed (e.g. 16-way testcontainers evictions).
Only propose fixes the numbers support. No generic advice.

### Recommendations baked in
- **Redaction**: the report and ledger cite paths, counts, tokens, durations, agent
  types — **never** transcript content, prompt text, or tool inputs beyond file
  paths. The parser already enforces this; keep it true in your prose.
- **Regression flag**: if `regression.regressed` is true, open the report with a
  ⚠️ line ("total tokens N% over the trailing median of M runs"). If
  `regression.available` is false (first few runs), say "no baseline yet".
- **retro_id**: put `retro_id` in the report's H1 and as the first ledger cell, so a
  ledger row maps back to its full report.

## Append the ledger line

Append ONE row to `docs/retros/ledger.md` (create the file with this header if missing):

```
# Workflow retro ledger

One row per run. Trend lines only — full detail lives in docs/retros/<retro_id>.md.

| retro_id | date | workflow | agents | total_tokens | cache_hit | active_min | top_action |
|----------|------|----------|-------:|-------------:|----------:|-----------:|------------|
```

Append-only — never rewrite prior rows. `workflow` is a short label (e.g.
"SDD: project-context"). `total_tokens` may be written compact (e.g. `5.6M`).
`top_action` is the single highest-value fix.

## Report template

```md
# Workflow retro — <workflow label> (<retro_id>)

**Date:** <date> · **Mode:** <deep|light> · **Agents:** <spawned> spawned (<with_transcript> with transcript)
**Active time:** <active_min> min<, calendar span N days if resumed> · **Cache hit:** <ratio>
<⚠️ regression line, if any>

## Telemetry
| # | agent | tokens | tools | duration | notes |
|--:|-------|-------:|------:|---------:|-------|
<one row per launch_order entry; "n/a (sync)" where no transcript>

Session totals: output <o>, cache-creation <cc>, input <i>, cache-read <cr> (cheap, per-turn). Tool calls <t>. Parallelism: <summary>.

## What worked / what was hard
- ...

## Duplicated context
- ...  (or "none detected")

## Missed / overlooked
- ...

## Actions (ranked)
1. ...

## Coverage caveats
<verbatim parser `notes` — e.g. the sync-subagent transcript gap>
```

## Finish
Print a 4–6 line summary in chat (headline tokens, agents, active time, top action,
regression flag) and the path to the written report. Keep it short — the file holds
the detail.
