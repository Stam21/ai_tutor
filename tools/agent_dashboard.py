#!/usr/bin/env python3
"""Local, read-only dashboard of Claude Code agents for this project (stdlib only).

Usage: python3 tools/agent_dashboard.py [--port 8765] [--projects-dir DIR] [--self-test]
"""
import argparse, html, json, os, re, sys, tempfile, time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

RUNNING_SECS = 90  # shortcut: mtime heuristic, upgrade if Claude Code exposes live status
TASK_RE = re.compile(r"\b(?:S\d+-T\d+|TOOL-\d+)\b")
_cache = {}  # path -> ((mtime, size), parsed)


def default_projects_dir():
    repo = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    repo = repo.split("/.claude/worktrees/")[0]  # run from a worktree: use the main repo
    return os.path.expanduser("~/.claude/projects/" + re.sub(r"[^A-Za-z0-9]", "-", repo))  # Claude maps every non-alphanumeric char to "-"


def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None


def summarize(inp):
    if not isinstance(inp, dict):
        return ""
    for k in ("command", "file_path", "path", "pattern", "url", "description", "query"):
        if isinstance(inp.get(k), str):
            return " ".join(inp[k].split())[:80]
    return ""


def parse_lines(lines):
    """Return stats for one transcript. Never keeps prompt/answer text except for task-id lookup."""
    msgs, first, last, model, tool, prompt_task = {}, None, None, None, None, None
    for line in lines:
        try:
            d = json.loads(line)
            if not isinstance(d, dict):
                continue
        except Exception:
            continue
        ts = parse_ts(d["timestamp"]) if isinstance(d.get("timestamp"), str) else None
        if ts:
            first = ts if first is None else min(first, ts)
            last = ts if last is None else max(last, ts)
        m = d.get("message")
        if not isinstance(m, dict):
            continue
        if d.get("type") == "user" and prompt_task is None:
            c = m.get("content")
            if isinstance(c, list):
                c = " ".join(b.get("text", "") for b in c if isinstance(b, dict))
            if isinstance(c, str):
                f = TASK_RE.search(c[:2000])
                prompt_task = f.group(0) if f else None
        if d.get("type") != "assistant":
            continue
        model = m.get("model") or model
        u = m.get("usage")
        if isinstance(u, dict):
            # same message id can repeat while streaming: keep the latest, count once
            msgs[m.get("id") or d.get("uuid") or len(msgs)] = (
                ts, [int(u.get(k) or 0) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")])
        c = m.get("content")
        if isinstance(c, list):
            for b in c:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    tool = (b.get("name") or "?", summarize(b.get("input")))
    tok, by_day = [0] * 4, {}
    for ts, u in msgs.values():
        for i in range(4):
            tok[i] += u[i]
        day = datetime.fromtimestamp(ts).strftime("%Y-%m-%d") if ts else "?"
        by_day[day] = by_day.get(day, 0) + sum(u)
    return dict(first=first, last=last, model=model, tool=tool, tok=tok, by_day=by_day, prompt_task=prompt_task)


def load(path):
    st = os.stat(path)
    key = (st.st_mtime, st.st_size)
    hit = _cache.get(path)
    if hit and hit[0] == key:
        return hit[1]
    with open(path, encoding="utf-8", errors="replace") as f:
        p = parse_lines(f)
    _cache[path] = (key, p)
    return p


def read_meta(path):
    try:
        with open(path[:-len(".jsonl")] + ".meta.json", encoding="utf-8") as f:
            m = json.load(f)
        return m if isinstance(m, dict) else {}
    except Exception:
        return {}


def collect(pdir, now=None):
    now = now or time.time()
    agents, sessions = [], 0
    try:
        top = os.listdir(pdir)
    except OSError:
        top = []
    files = []
    for n in top:
        p = os.path.join(pdir, n)
        if n.endswith(".jsonl"):
            sessions += 1
            files.append((p, None))
        elif os.path.isdir(p):
            sub = os.path.join(p, "subagents")
            try:
                files += [(os.path.join(sub, s), True) for s in os.listdir(sub) if s.endswith(".jsonl")]
            except OSError:
                pass
    for p, is_sub in files:
        try:
            s, mt = load(p), os.stat(p).st_mtime
        except OSError:
            continue
        meta = read_meta(p) if is_sub else {}
        desc = meta.get("description")
        t = TASK_RE.search(desc or "")
        run = now - mt < RUNNING_SECS
        agents.append(dict(
            role=meta.get("agentType") or ("agent" if is_sub else "project-manager"), sub=bool(is_sub),
            desc=desc, task=t.group(0) if t else s["prompt_task"], model=s["model"] or meta.get("model"),
            start=s["first"], dur=(s["last"] - s["first"]) if s["first"] and s["last"] else None,
            tool=s["tool"], tok=s["tok"], by_day=s["by_day"], running=run, mtime=mt))
    return agents, sessions


def fmt_n(n):
    return f"{n:,}"


def fmt_dur(s):
    if s is None:
        return "—"
    s = int(s)
    return f"{s // 3600}h{s % 3600 // 60:02d}m" if s >= 3600 else f"{s // 60}m{s % 60:02d}s"


def e(x):
    return "—" if x in (None, "") else html.escape(str(x))


def table(head, rows):
    h = "".join(f"<th>{c}</th>" for c in head)
    b = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f"<table><tr>{h}</tr>{b}</table>"


def render(pdir, now=None):
    now = now or time.time()
    agents, sessions = collect(pdir, now)
    today = datetime.fromtimestamp(now).strftime("%Y-%m-%d")
    all_t = sum(sum(a["tok"]) for a in agents)
    today_t = sum(a["by_day"].get(today, 0) for a in agents)
    running = sorted((a for a in agents if a["running"]), key=lambda a: a["start"] or 0)
    ts = lambda t: datetime.fromtimestamp(t).strftime("%H:%M:%S") if t else "—"
    tk = lambda a: " / ".join(fmt_n(x) for x in a["tok"])
    now_rows = [[e(a["role"]), e(a["task"] or a["desc"]), e(a["model"]), ts(a["start"]),
                 fmt_dur(now - a["start"] if a["start"] else None),
                 e(f"{a['tool'][0]}: {a['tool'][1]}" if a["tool"] else None), tk(a)] for a in running]
    roles = {}
    for a in agents:
        r = roles.setdefault(a["role"], dict(n=0, tok=[0] * 4, dur=0))
        r["n"] += 1
        r["dur"] += a["dur"] or 0
        for i in range(4):
            r["tok"][i] += a["tok"][i]
    role_rows = [[e(k)] + [fmt_n(v["n"])] + [fmt_n(x) for x in v["tok"]] +
                 [fmt_dur(v["dur"]), fmt_n(sum(v["tok"]) // v["n"])] for k, v in sorted(roles.items())]
    done = sorted((a for a in agents if a["sub"] and not a["running"]), key=lambda a: -a["mtime"])[:50]
    rec_rows = [[e(a["role"]), e(a["task"] or a["desc"]), "finished", fmt_dur(a["dur"]), tk(a)] for a in done]
    return f"""<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<title>Agent dashboard</title><style>
:root{{color-scheme:light dark}}body{{font:14px system-ui,sans-serif;margin:1.5em}}
table{{border-collapse:collapse;margin-bottom:1.5em}}td,th{{border:1px solid #8886;padding:3px 8px;text-align:left}}
</style></head><body>
<h1>Agent dashboard</h1>
<p><b>Tokens today:</b> {fmt_n(today_t)} · <b>all-time:</b> {fmt_n(all_t)} · <b>sessions:</b> {sessions} · <b>subagents:</b> {sum(a['sub'] for a in agents)}
(tokens = input+output+cache write+cache read)</p>
<h2>Now: {len(running)} running</h2>
{table(["Role", "Task", "Model", "Started", "Running for", "Last action", "Tokens in / out / cache write / cache read"], now_rows)}
<h2>Totals by role</h2>
{table(["Role", "Agents", "Input", "Output", "Cache write", "Cache read", "Active time", "Avg tokens/agent"], role_rows)}
<h2>Recent agents (last 50 finished)</h2>
{table(["Role", "Task", "Status", "Duration", "Tokens in / out / cache write / cache read"], rec_rows)}
</body></html>"""


def self_test():
    now = 1_800_000_000.0
    iso = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    A = lambda i, mid, out, t: json.dumps({"type": "assistant", "timestamp": iso(t), "message": {
        "id": mid, "model": "m1", "usage": {"input_tokens": i, "output_tokens": out, "cache_creation_input_tokens": 1, "cache_read_input_tokens": 2},
        "content": [{"type": "tool_use", "name": "Bash", "input": {"command": "ls   -la"}}]}})
    lines = [json.dumps({"type": "user", "timestamp": iso(now), "message": {"role": "user", "content": "Task S03-T26 secret"}}),
             A(10, "a", 5, now + 1), A(10, "a", 7, now + 2), "{not json", json.dumps({"type": "weird"}), A(1, "b", 1, now + 3)]
    s = parse_lines(lines)
    assert s["tok"] == [11, 8, 2, 4], s["tok"]  # duplicate id "a" counted once (latest)
    assert s["prompt_task"] == "S03-T26" and s["tool"] == ("Bash", "ls -la") and s["model"] == "m1"
    with tempfile.TemporaryDirectory() as d:
        sub = os.path.join(d, "sess", "subagents")
        os.makedirs(sub)
        open(os.path.join(d, "sess.jsonl"), "w").write("\n".join(lines))
        open(os.path.join(sub, "agent-x.jsonl"), "w").write("\n".join(lines))
        json.dump({"agentType": "reviewer", "description": "Review TOOL-01 thing"}, open(os.path.join(sub, "agent-x.meta.json"), "w"))
        ag, n = collect(d, now + 4)
        assert n == 1 and len(ag) == 2
        r = [a for a in ag if a["sub"]][0]
        assert r["role"] == "reviewer" and r["task"] == "TOOL-01"
        assert "reviewer" in render(d, now + 4)
    print("self-test OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--projects-dir", default=default_projects_dir())
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args()
    if a.self_test:
        return self_test()

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            body = render(a.projects_dir).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    print(f"Serving http://127.0.0.1:{a.port} (projects: {a.projects_dir})")
    HTTPServer(("127.0.0.1", a.port), H).serve_forever()


if __name__ == "__main__":
    sys.exit(main())
