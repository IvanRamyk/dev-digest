# Workflow retro ledger

One row per run. Trend lines only — full detail lives in `docs/retros/<retro_id>.md`.

| retro_id | date | workflow | agents | total_tokens | cache_hit | active_min | top_action |
|----------|------|----------|-------:|-------------:|----------:|-----------:|------------|
| 2026-08-29-aadc | 2026-08-29 | SDD: project-context (+ workflow-retro skill) | 12 | 5.6M* | 0.996 | 77 | Checkpoint before parallel review bursts — the arch/sec/plan trio re-ran after a usage-limit abort |

\* real-cost tokens (output 401k + cache-creation 5.22M + input 194k); cache-read (51.8M, cheap, per-turn) excluded from the headline.
