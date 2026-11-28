#!/usr/bin/env python3
"""
workflow-retro — deterministic telemetry parser for a Claude Code multi-agent run.

Reads the session transcript(s) on disk and emits ONE JSON object the skill turns
into a retro report. It is the `deep`-mode engine: a parent turn's own `usage` does
NOT include a spawned subagent's tokens (subagents live in SEPARATE jsonl files), so
summing only the parent undercounts. This walks the parent jsonl AND every subagent
transcript and attributes cost per agent / per stage / session-total.

Grounded on the real on-disk layout (verified 2026-10-08):
  parent:    ~/.claude/projects/<slug>/<sessionId>.jsonl
  subagents: ~/.claude/projects/<slug>/<sessionId>/subagents/agent-<agentId>.jsonl  (any depth)
Each event line may carry `message.usage` {input_tokens, output_tokens,
cache_read_input_tokens, cache_creation_input_tokens}, `message.content[]` with
`tool_use` blocks, `timestamp`, `isSidechain`, and error markers.

REDACTION (recommendation #1): this script emits ONLY paths, counts, tokens,
timestamps, tool names, model ids, and short subagent_type/description labels.
It never emits prompt text, tool inputs beyond file paths, or any message content.

Usage:
  parse_session.py [--session PATH] [--light] [--ledger PATH] [--regress-threshold 0.30]
Exit 0 with JSON on stdout; exit 2 with a JSON {"error": ...} if no session found.
"""
from __future__ import annotations
import argparse, glob, json, os, re, sys, hashlib, datetime as dt

HOME = os.path.expanduser("~")
PROJECTS = os.path.join(HOME, ".claude", "projects")
TOKEN_KEYS = ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
IDLE_GAP_S = 300  # gaps longer than this are "idle" (resumed session) and excluded from active time


def _iter_events(path):
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    yield json.loads(line)
                except Exception:
                    continue
    except OSError:
        return


def _parse_ts(s):
    if not s:
        return None
    try:
        return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


def aggregate(path):
    """Roll one transcript file up into a metrics dict. Content is never retained."""
    tokens = {k: 0 for k in TOKEN_KEYS}
    tools: dict[str, int] = {}
    reads: set[str] = set()      # file paths touched by Read/Edit/Write tool_use
    spawns: list[dict] = []      # ordered Agent/Task tool_use blocks (for the parent)
    agent_ids: dict[str, str] = {}  # tool_use_id -> agentId, scraped from tool_result text
    models: set[str] = set()
    errors = 0
    first = last = None
    tstamps: list = []
    n = 0
    for ev in _iter_events(path):
        n += 1
        ts = _parse_ts(ev.get("timestamp"))
        if ts:
            first = ts if first is None or ts < first else first
            last = ts if last is None or ts > last else last
            tstamps.append(ts)
        if ev.get("isApiErrorMessage") or ev.get("apiErrorStatus"):
            errors += 1
        msg = ev.get("message")
        if not isinstance(msg, dict):
            continue
        if msg.get("model"):
            models.add(msg["model"])
        u = msg.get("usage")
        if isinstance(u, dict):
            for k in TOKEN_KEYS:
                tokens[k] += int(u.get(k) or 0)
        for b in msg.get("content", []) or []:
            if not isinstance(b, dict):
                continue
            # tool_result: scrape "agentId: <id>" so a spawn can be linked to its
            # on-disk subagent transcript (agent-<id>.jsonl).
            if b.get("type") == "tool_result":
                tid = b.get("tool_use_id")
                c = b.get("content")
                txt = c if isinstance(c, str) else " ".join(
                    x.get("text", "") for x in c if isinstance(x, dict)) if isinstance(c, list) else ""
                m = re.search(r"agentId:\s*([0-9a-fA-F]{6,})", txt)
                if tid and m:
                    agent_ids[tid] = m.group(1)
                continue
            if b.get("type") != "tool_use":
                continue
            name = b.get("name") or "?"
            tools[name] = tools.get(name, 0) + 1
            inp = b.get("input") or {}
            if name in ("Read", "Edit", "Write", "NotebookEdit"):
                p = inp.get("file_path") or inp.get("notebook_path")
                if isinstance(p, str):
                    reads.add(p)
            if name in ("Agent", "Task"):
                spawns.append({
                    "tool_use_id": b.get("id"),
                    "subagent_type": inp.get("subagent_type") or "general-purpose",
                    "description": inp.get("description") or "",
                    "background": bool(inp.get("run_in_background")),
                    "ts": ev.get("timestamp"),
                })
    dur = (last - first).total_seconds() if (first and last) else 0.0
    # active time = calendar span minus idle gaps (a resumed session sits idle for
    # hours/days between bursts; that time is not "work").
    tstamps.sort()
    active = sum((tstamps[i] - tstamps[i - 1]).total_seconds()
                 for i in range(1, len(tstamps))
                 if (tstamps[i] - tstamps[i - 1]).total_seconds() <= IDLE_GAP_S)
    # stamp each spawn with the agentId scraped from its tool_result (if any)
    for s in spawns:
        s["agent_id"] = agent_ids.get(s.get("tool_use_id"))
    return {
        "events": n,
        "tokens": tokens,
        "tool_calls": tools,
        "tool_total": sum(tools.values()),
        "files_touched": sorted(reads),
        "spawns": spawns,
        "models": sorted(models),
        "errors": errors,
        "first_ts": first.isoformat() if first else None,
        "last_ts": last.isoformat() if last else None,
        "duration_s": round(dur, 1),
        "active_s": round(active, 1),
    }


def resolve_session(explicit):
    if explicit:
        return explicit if os.path.exists(explicit) else None
    cwd = os.getcwd()
    slug = re.sub(r"[/.]", "-", cwd)
    cand = sorted(glob.glob(os.path.join(PROJECTS, slug, "*.jsonl")), key=os.path.getmtime)
    if cand:
        return cand[-1]
    # Fallback: newest session anywhere whose first event cwd matches.
    best = None
    for f in glob.glob(os.path.join(PROJECTS, "*", "*.jsonl")):
        for ev in _iter_events(f):
            if ev.get("cwd") == cwd:
                if best is None or os.path.getmtime(f) > os.path.getmtime(best):
                    best = f
            break
    return best


def find_subagents(session_path):
    """All subagent transcripts under the session dir, at any nesting depth."""
    sid_dir = session_path[:-6]  # strip ".jsonl"
    return sorted(glob.glob(os.path.join(sid_dir, "**", "agent-*.jsonl"), recursive=True))


def overlap_metrics(intervals):
    """Max concurrency + wall-clock vs summed duration over [start,end] intervals."""
    pts = []
    for a, b in intervals:
        if a and b:
            pts.append((a, 1)); pts.append((b, -1))
    if not pts:
        return {"max_concurrency": 0, "wall_clock_s": 0.0, "summed_s": 0.0, "parallel": False}
    pts.sort(key=lambda x: (x[0], -x[1]))
    cur = mx = 0
    for _, d in pts:
        cur += d; mx = max(mx, cur)
    starts = [a for a, _ in intervals if a]; ends = [b for _, b in intervals if b]
    wall = (max(ends) - min(starts)).total_seconds() if starts and ends else 0.0
    summed = sum((b - a).total_seconds() for a, b in intervals if a and b)
    return {"max_concurrency": mx, "wall_clock_s": round(wall, 1),
            "summed_s": round(summed, 1), "parallel": mx > 1}


def ledger_regression(ledger_path, total_tokens, wall_s, threshold):
    """Recommendation #2: flag if this run is >threshold worse than the trailing median."""
    if not ledger_path or not os.path.exists(ledger_path):
        return {"available": False}
    tok, wall = [], []
    for line in open(ledger_path, encoding="utf-8"):
        if not line.strip().startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        # Parsing columns by header is brittle; pull numeric cells heuristically and
        # take the largest on the row as that run's total tokens.
        nums = []
        for c in cells:
            cc = c.replace(",", "")
            mm = re.fullmatch(r"(\d+(?:\.\d+)?)([kKmM]?)", cc)
            if mm:
                v = float(mm.group(1)) * {"": 1, "k": 1e3, "m": 1e6}[mm.group(2).lower() or ""]
                nums.append(v)
        # best-effort: largest number on the row ~ total tokens
        if nums:
            tok.append(max(nums))
    def med(xs):
        xs = sorted(xs)
        return xs[len(xs) // 2] if xs else None
    mt = med(tok)
    if mt is None:
        return {"available": False}
    return {
        "available": True,
        "median_total_tokens": mt,
        "current_total_tokens": total_tokens,
        "regressed": total_tokens > mt * (1 + threshold),
        "threshold": threshold,
        "runs_in_ledger": len(tok),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--session", default=None, help="path to parent session .jsonl (default: current cwd's newest)")
    ap.add_argument("--light", action="store_true", help="parent only; skip subagent transcripts (approximate)")
    ap.add_argument("--ledger", default="docs/retros/ledger.md")
    ap.add_argument("--regress-threshold", type=float, default=0.30)
    args = ap.parse_args()

    session = resolve_session(args.session)
    if not session:
        print(json.dumps({"error": "no session transcript found", "cwd": os.getcwd()}))
        return 2

    parent = aggregate(session)
    mode = "light" if args.light else "deep"

    # launch order from the parent spawn list (ground truth for order/type/count)
    for i, s in enumerate(parent["spawns"]):
        s["order"] = i + 1
    spawn_by_agent = {s["agent_id"]: s for s in parent["spawns"] if s.get("agent_id")}

    subagents = []
    if not args.light:
        for f in find_subagents(session):
            a = aggregate(f)
            aid = re.sub(r"^agent-|\.jsonl$", "", os.path.basename(f))
            a["agent_id"] = aid
            a["transcript"] = f
            # link to its spawn by agentId (scraped from the parent tool_result)
            sp = spawn_by_agent.get(aid, {})
            a["subagent_type"] = sp.get("subagent_type", "unknown")
            a["description"] = sp.get("description", "")
            a["order"] = sp.get("order")
            a["background"] = sp.get("background", False)
            subagents.append(a)
        subagents.sort(key=lambda x: (x.get("order") is None, x.get("order") or 0))

    # ---- rollups ----
    def sum_tokens(objs):
        t = {k: 0 for k in TOKEN_KEYS}
        for o in objs:
            for k in TOKEN_KEYS:
                t[k] += o["tokens"][k]
        return t

    all_objs = [parent] + subagents
    totals = sum_tokens(all_objs)
    total_tokens = totals["input_tokens"] + totals["output_tokens"] + totals["cache_read_input_tokens"] + totals["cache_creation_input_tokens"]
    cacheable = totals["input_tokens"] + totals["cache_read_input_tokens"]
    cache_hit = round(totals["cache_read_input_tokens"] / cacheable, 4) if cacheable else 0.0

    intervals = [(_parse_ts(a["first_ts"]), _parse_ts(a["last_ts"])) for a in subagents]
    par = overlap_metrics(intervals)
    # session wall-clock: ACTIVE time (idle gaps excluded) is the meaningful figure
    # for a resumed session; calendar span is kept as context.
    session_wall = parent["active_s"]
    calendar_span = parent["duration_s"]

    # duplicated-context heuristic: files touched by >=2 agents (parent counts as one)
    file_owners: dict[str, list[str]] = {}
    for a in all_objs:
        who = a.get("subagent_type", "MAIN") if a is not parent else "MAIN"
        for p in a["files_touched"]:
            file_owners.setdefault(p, []).append(who)
    duplicated = {p: owners for p, owners in file_owners.items() if len(owners) >= 2}

    reg = ledger_regression(args.ledger, total_tokens, session_wall, args.regress_threshold)

    # retro_id (recommendation #3)
    date = (_parse_ts(parent["first_ts"]) or dt.datetime.now()).strftime("%Y-%m-%d")
    retro_id = date + "-" + hashlib.sha1((session + str(parent["first_ts"])).encode()).hexdigest()[:4]

    out = {
        "retro_id": retro_id,
        "mode": mode,
        "session_file": session,
        "date": date,
        "session": {
            "total_tokens": total_tokens,
            "tokens": totals,
            "cache_hit_ratio": cache_hit,
            "tool_total": sum(a["tool_total"] for a in all_objs),
            "agents_spawned": len(parent["spawns"]),
            "agents_with_transcript": len(subagents),
            "active_wall_clock_s": session_wall,
            "calendar_span_s": calendar_span,
            "errors": sum(a["errors"] for a in all_objs),
        },
        "parallelism": par,
        "main_thread": {k: parent[k] for k in ("tokens", "tool_calls", "tool_total", "duration_s", "models", "errors", "events")},
        "launch_order": [
            {"order": s.get("order"), "subagent_type": s.get("subagent_type"),
             "description": s.get("description"), "background": s.get("background")}
            for s in parent["spawns"]
        ],
        "subagents": [
            {"agent_id": a.get("agent_id"), "order": a.get("order"), "subagent_type": a.get("subagent_type"),
             "description": a.get("description"), "background": a.get("background"),
             "tokens": a["tokens"],
             "total_tokens": sum(a["tokens"].values()),
             "tool_total": a["tool_total"], "tool_calls": a["tool_calls"],
             "duration_s": a["duration_s"], "errors": a["errors"], "events": a["events"],
             "files_touched": a["files_touched"], "models": a["models"]}
            for a in subagents
        ],
        "duplicated_context": duplicated,
        "regression": reg,
        "notes": [],
    }
    if args.light:
        out["notes"].append("light mode: subagent costs NOT included — parent-thread tokens only (approximate).")
    gap = len(parent["spawns"]) - len(subagents)
    if not args.light and gap > 0:
        out["notes"].append(
            f"{gap} of {len(parent['spawns'])} spawned agents have NO on-disk transcript: this harness "
            "persists a jsonl only for BACKGROUND agents (run_in_background) — synchronous subagents' "
            "token/tool/duration costs are not recoverable from disk. Launch order & types below are still "
            "ground-truth (from the parent). Treat per-subagent deep metrics as covering background agents only.")
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
