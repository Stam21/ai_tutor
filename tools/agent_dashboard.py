#!/usr/bin/env python3
"""Local admin dashboard of Claude Code agents for this project (stdlib only, one file).

Usage: python3 tools/agent_dashboard.py [--port 8765] [--projects-dir DIR] [--self-test]
       python3 tools/agent_dashboard.py --hook      # Claude Code PreToolUse hook (stop flags)
Cycle time is measured from the first agent start to the first squash-merge on main, as a stand-in for IN PROGRESS -> DONE.
Binds to 127.0.0.1 only. POST endpoints need the per-process token embedded in the page.
"""
import json, os, re, sys, time

AGENT_RE = re.compile(r"a[0-9a-f]{16,}")
TASK_OK = re.compile(r"(S\d{2}-T\d{2}|TOOL-\d+)")
TASK_RE = re.compile(r"\b(?:S\d+-T\d+|TOOL-\d+)\b")
STATUS_RE = re.compile(r"STATUS:\s*(COMPLETED|BLOCKED|STOPPED|MERGED|NEEDS_REREVIEW)")
STOP_MSG = ("STOPPED by the owner from the dashboard. Do not run more tools. "
            "Reply now with STATUS: STOPPED and a one-line summary of where you stopped.")
RUNNING_SECS = 90  # shortcut: mtime heuristic, upgrade if Claude Code exposes live status
# shortcut: hardcoded prices, verify against current Anthropic pricing. USD per million tokens: in, out, cache write, cache read
PRICES = {
    "opus": (15.0, 75.0, 18.75, 1.50),
    "sonnet": (3.0, 15.0, 3.75, 0.30),
    "haiku": (1.0, 5.0, 1.25, 0.10),
    "other": (3.0, 15.0, 3.75, 0.30),
}
_cache = {}  # path -> ((mtime, size), parsed)
_git = [0, []]


def repo_root():
    return os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")).split("/.claude/worktrees/")[0]


def control_dir(repo=None):
    return os.path.join(repo or repo_root(), ".claude", "agent-control")


def default_projects_dir():
    return os.path.expanduser("~/.claude/projects/" + re.sub(r"[^A-Za-z0-9]", "-", repo_root()))  # Claude maps every non-alphanumeric char to "-"


# ---------------------------------------------------------------- hook mode (kept light: no parsing, no http imports)
def hook_run(payload, ctrl):
    """Return (exit_code, stderr_text). Any problem -> (0, '')."""
    try:
        cwd = str(payload.get("cwd") or "")
        ids = []
        if "/.claude/worktrees/" in cwd:
            ids += re.findall(r"/\.claude/worktrees/agent-(a[0-9a-f]{16,})", cwd)
        ids += re.findall(r"/subagents/agent-(a[0-9a-f]{16,})\.jsonl\Z", str(payload.get("transcript_path") or ""))
        ids += [str(payload.get("agent_id") or "")]  # newer Claude Code versions send agent_id for subagent calls
        for i in ids:
            if AGENT_RE.fullmatch(i) and os.path.exists(os.path.join(ctrl, "stop", i)):
                return 2, STOP_MSG
    except Exception:
        pass
    return 0, ""


def hook_main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        code, msg = hook_run(payload if isinstance(payload, dict) else {}, control_dir())
    except Exception:
        code, msg = 0, ""
    if msg:
        print(msg, file=sys.stderr)
    sys.exit(code)


if "--hook" in sys.argv[1:2]:
    hook_main()

import argparse, secrets, subprocess, tempfile, threading, uuid  # noqa: E402 (after hook fast path)
from datetime import datetime, timezone  # noqa: E402
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer  # noqa: E402


# ---------------------------------------------------------------- parsing
def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None


def family(model):
    m = str(model or "").lower()
    return next((f for f in ("opus", "sonnet", "haiku") if f in m), "other")


def cost_of(usage, model):
    return sum(u * p for u, p in zip(usage, PRICES[family(model)])) / 1e6


SECRET_RES = [
    (re.compile(r"(?i)(\b\w*(?:KEY|TOKEN|SECRET|PASSWORD)\w*=)\S+"), r"\1***"),
    (re.compile(r"(?i)(\b\w*(?:KEY|TOKEN|SECRET|PASSWORD)\w*\s*:\s*)[^\s,;]+"), r"\1***"),
    (re.compile(r"(?<=://)[^/\s:@]+:[^/\s@]+@"), "***@"),
    (re.compile(r"\b(?:ghp_|github_pat_)[A-Za-z0-9_]{8,}"), "***"),
    (re.compile(r"Bearer\s+\S+"), "Bearer ***"),
    (re.compile(r"\bsk-[A-Za-z0-9_\-]{8,}"), "***"),
]


def mask(s):
    for r, sub in SECRET_RES:
        s = r.sub(sub, s)
    return s


def summarize(inp):
    if not isinstance(inp, dict):
        return ""
    for k in ("command", "file_path", "path", "pattern", "url", "description", "query"):
        if isinstance(inp.get(k), str):
            return mask(" ".join(inp[k].split()))[:80]
    return ""


def _entry(d, st, msgs):
    ts = parse_ts(d["timestamp"]) if isinstance(d.get("timestamp"), str) else None
    m = d.get("message")
    if ts:
        st["first"] = ts if st["first"] is None else min(st["first"], ts)
        st["last"] = ts if st["last"] is None else max(st["last"], ts)
    if not isinstance(m, dict):
        return
    if d.get("type") == "user" and st["prompt_task"] is None:
        c = m.get("content")
        if isinstance(c, list):
            c = " ".join(b.get("text", "") for b in c if isinstance(b, dict) and isinstance(b.get("text", ""), str))
        if isinstance(c, str):
            f = TASK_RE.search(c[:2000])
            st["prompt_task"] = f.group(0) if f else None
    if d.get("type") != "assistant":
        return
    u = m.get("usage")
    usage = [int(u.get(k) or 0) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")] if isinstance(u, dict) else None
    model = m.get("model") if isinstance(m.get("model"), str) else None
    tool, status = None, None
    c = m.get("content")
    if isinstance(c, list):
        for b in c:
            if not isinstance(b, dict):
                continue
            if b.get("type") == "tool_use":
                tool = (str(b.get("name") or "?"), summarize(b.get("input")))
            elif b.get("type") == "text" and isinstance(b.get("text"), str):
                f = STATUS_RE.findall(b["text"])
                status = f[-1] if f else status
    # all parsing succeeded: now commit (a bad line never leaves partial state)
    st["model"] = model or st["model"]
    st["tool"] = tool or st["tool"]
    st["status"] = status or st["status"]
    if usage:
        # same message id can repeat while streaming: keep the latest, count once
        msgs[m.get("id") or d.get("uuid") or len(msgs)] = (ts, usage, st["model"])


def parse_lines(lines):
    """Return stats for one transcript. Never keeps prompt/answer text except for task-id lookup."""
    st = dict(first=None, last=None, model=None, tool=None, prompt_task=None, status=None)
    msgs = {}
    for line in lines:
        try:
            d = json.loads(line)
            if isinstance(d, dict):
                _entry(d, st, msgs)
        except Exception:
            continue  # wrong field types or invalid JSON: skip the line
    tok, cost, by_hour, by_model = [0] * 4, 0.0, {}, {}
    for ts, u, model in msgs.values():
        c = cost_of(u, model)
        for i in range(4):
            tok[i] += u[i]
        cost += c
        h = by_hour.setdefault(datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H") if ts else "?", [0, 0.0])
        h[0] += sum(u); h[1] += c
        mm = by_model.setdefault(family(model), [0, 0.0])
        mm[0] += sum(u); mm[1] += c
    return dict(st, tok=tok, cost=cost, by_hour=by_hour, by_model=by_model)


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


def collect(pdir, now=None, ctrl=None):
    now = now or time.time()
    agents, sessions, files = [], 0, []
    for n in os.listdir(pdir):  # OSError propagates: build_state reports it as the banner error
        p = os.path.join(pdir, n)
        if n.endswith(".jsonl"):
            sessions += 1
            files.append((p, False))
        elif os.path.isdir(p):
            sub = os.path.join(p, "subagents")
            try:
                files += [(os.path.join(sub, s), True) for s in os.listdir(sub) if s.endswith(".jsonl")]
            except OSError:
                pass
    live = {p for p, _ in files}
    for k in [k for k in _cache if k not in live]:
        del _cache[k]  # prune deleted transcripts
    for p, is_sub in files:
        try:
            s, mt = load(p), os.stat(p).st_mtime
        except OSError:
            continue
        meta = read_meta(p) if is_sub else {}
        desc = meta.get("description") if isinstance(meta.get("description"), str) else None
        t = TASK_RE.search(desc or "")
        aid = os.path.basename(p)[len("agent-"):-len(".jsonl")] if is_sub and os.path.basename(p).startswith("agent-") else os.path.basename(p)[:-6]
        run = now - mt < RUNNING_SECS
        status = "running" if run else "finished"
        stoppable = bool(is_sub and AGENT_RE.fullmatch(aid))
        stopping = False
        flag = os.path.join(ctrl, "stop", aid) if ctrl and stoppable else None
        if flag and os.path.exists(flag):
            try:
                old = now - os.stat(flag).st_mtime > 3600
            except OSError:
                old = False
            if s["status"] == "STOPPED" or old:
                try:
                    os.remove(flag)  # agent reported STOPPED, or stale flag (>1h)
                except OSError:
                    pass
            elif run:  # quiet transcript (long tool call): keep the flag, don't show "stopping"
                stopping, status = True, "stopping"
        if status == "running" and not stopping and (s["status"] or (s["tool"] and s["tool"][0] == "SubagentHandback")):
            status = "finished"  # final STATUS: line or SubagentHandback: done even if mtime is fresh
        if status == "finished" and s["status"] in ("BLOCKED",):
            status = "failed"
        agents.append(dict(
            id=aid, role=meta.get("agentType") if isinstance(meta.get("agentType"), str) else ("agent" if is_sub else "project-manager"),
            sub=is_sub, desc=desc, task=t.group(0) if t else s["prompt_task"],
            model=s["model"] or (meta.get("model") if isinstance(meta.get("model"), str) else None),
            start=s["first"], last=s["last"], tool=s["tool"], tok=s["tok"], cost=s["cost"], by_hour=s["by_hour"], by_model=s["by_model"],
            status=status, stoppable=stoppable and status in ("running", "stopping"), stopping=stopping, mtime=mt))
    return agents, sessions


# ---------------------------------------------------------------- git, sprint, inbox
def git_merges(repo, now):
    if now - _git[0] < 30:
        return _git[1]
    out = []
    try:
        # shortcut: reads only the last 400 commits on origin/main, older merges are not seen; raise -n or paginate if history outgrows it
        r = subprocess.run(["git", "-C", repo, "log", "origin/main", "-n", "400", "--format=%ct%x09%s"],
                           capture_output=True, text=True, timeout=5)
        for ln in r.stdout.splitlines():
            ts, _, subj = ln.partition("\t")
            m = re.match(r"(S\d{2}-T\d{2}|TOOL-\d+)\b", subj)
            if m and ts.isdigit():
                out.append((int(ts), m.group(1)))
    except Exception:
        pass
    _git[0], _git[1] = now, out
    return out


def cycle_times(first_start, merges, now):
    """Seconds from a task's first agent start (IN PROGRESS) to its first merge (DONE), merged in the last 14 days.
    Later commits that repeat the task id (follow-ups) are not extra cycles."""
    done = {}
    for ts, t in merges:
        done[t] = min(ts, done.get(t, ts))
    return [ts - first_start[t] for t, ts in done.items() if t in first_start and ts > first_start[t] and now - ts < 14 * 86400]


def parse_sprint_text(readme, read_sprint):
    m = re.search(r"\*\*Active sprint:\*\*\s*\[[^\]]*\]\(([^)]+)\)", readme)
    if not m:
        return None
    fn = os.path.basename(m.group(1))
    text = read_sprint(fn)
    if text is None:
        return None
    title = re.search(r"^# (.+)$", text, re.M)
    tasks = []
    for b in re.split(r"^(?=### )", text, flags=re.M):
        h = re.match(r"### (S\d{2}-T\d{2}) [—–-] (.+)", b)
        if not h:
            continue
        g = lambda k: (re.search(rf"^- {k}:\s*(.*)$", b, re.M) or [None, ""])[1].strip()
        tasks.append(dict(id=h.group(1), title=h.group(2).strip(), owner=g("Owner"), depends=re.findall(r"S\d{2}-T\d{2}", g("Depends on"))))
    return dict(file=fn, title=title.group(1) if title else fn, tasks=tasks)


def parse_sprint(repo):
    def rd(fn):
        try:
            with open(os.path.join(repo, "sprints", fn), encoding="utf-8") as f:
                return f.read()
        except OSError:
            return None
    r = rd("README.md")
    return parse_sprint_text(r, rd) if r else None


def inbox_path(ctrl):
    return os.path.join(ctrl, "inbox.jsonl")


def inbox_append(ctrl, task, note):
    if not TASK_OK.fullmatch(task or ""):
        raise ValueError("invalid task id")
    if not isinstance(note, str) or len(note) > 500:
        raise ValueError("note must be at most 500 characters")
    rec = dict(id=uuid.uuid4().hex[:8], ts=int(time.time()), action="assign", task=task, note=note, status="queued")
    os.makedirs(ctrl, exist_ok=True)
    with open(inbox_path(ctrl), "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")
    return rec


def inbox_read(ctrl):
    out = []
    try:
        with open(inbox_path(ctrl), encoding="utf-8") as f:
            for ln in f:
                try:
                    d = json.loads(ln)
                    if isinstance(d, dict) and isinstance(d.get("id"), str) and isinstance(d.get("task"), str):
                        out.append(dict(id=d["id"], ts=d.get("ts"), task=d["task"], note=str(d.get("note") or "")[:500],
                                        status=str(d.get("status") or "queued"), reason=str(d.get("reason") or "")[:200]))
                except Exception:
                    continue
    except OSError:
        pass
    return out[-50:]


BL_KINDS, BL_AREAS, BL_PRIOS = ("bug", "feature", "change"), ("web", "api", "content", "infra", "tooling"), ("high", "normal", "low")
BL_LOCK = threading.Lock()  # shortcut: serialises this process only (the PM edits the file by hand), upgrade to flock if two dashboards ever run


def backlog_path(repo):
    return os.path.join(repo, "sprints", "backlog.jsonl")


def _bl_lines(path):
    try:
        with open(path, encoding="utf-8") as f:
            return [ln for ln in f.read().split("\n") if ln.strip()]
    except FileNotFoundError:
        return []


def _bl_save(path, lines):  # temp file + rename: a crash never truncates the backlog
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{uuid.uuid4().hex[:6]}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("".join(ln + "\n" for ln in lines))
    os.replace(tmp, path)


def backlog_read(repo):
    out = []
    for ln in _bl_lines(backlog_path(repo)):
        try:
            d = json.loads(ln)
        except ValueError:
            continue
        if isinstance(d, dict) and isinstance(d.get("id"), str):
            out.append(d)
    return out


def _bl_fields(d):
    kind, area, prio, text = d.get("kind"), d.get("area") or None, d.get("priority") or None, d.get("text")
    if kind not in BL_KINDS or (area and area not in BL_AREAS) or (prio and prio not in BL_PRIOS):
        raise ValueError("invalid kind, area or priority")
    if not isinstance(text, str) or not text.strip() or len(text) > 2000:
        raise ValueError("text is required, at most 2000 characters")
    f = dict(kind=kind, text=text.strip())
    if area: f["area"] = area
    if prio: f["priority"] = prio
    return f


def backlog_change(repo, op, d):
    path = backlog_path(repo)
    with BL_LOCK:
        lines = _bl_lines(path)
        if op == "add":
            rec = dict(id=uuid.uuid4().hex[:8], createdAt=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), **_bl_fields(d), status="new", cards=[], note="")
            _bl_save(path, lines + [json.dumps(rec, ensure_ascii=False)])
            return rec
        for i, ln in enumerate(lines):
            try:
                it = json.loads(ln)
            except ValueError:
                continue
            if isinstance(it, dict) and it.get("id") == d.get("id"):
                if it.get("status") != "new":
                    raise ValueError("only new items can be changed")
                if op == "delete":
                    del lines[i]
                else:
                    it = {k: v for k, v in it.items() if k not in ("area", "priority")}
                    it.update(_bl_fields(d)); lines[i] = json.dumps(it, ensure_ascii=False)
                _bl_save(path, lines)
                return {"ok": True}
        raise ValueError("item not found")


def stop_agent(ctrl, aid):
    if not isinstance(aid, str) or not AGENT_RE.fullmatch(aid):
        raise ValueError("invalid agent id")
    os.makedirs(os.path.join(ctrl, "stop"), exist_ok=True)
    open(os.path.join(ctrl, "stop", aid), "a").close()


# ---------------------------------------------------------------- state
def build_state(pdir, repo, now=None):
    now = now or time.time()
    ctrl = control_dir(repo)
    err, agents, sessions = None, [], 0
    try:
        agents, sessions = collect(pdir, now, ctrl)
    except OSError as ex:
        err = f"Can't read transcripts at {pdir}: {ex.strerror or ex}"
    fmt = lambda t, f: datetime.fromtimestamp(t).strftime(f)
    today, yday = fmt(now, "%Y-%m-%d"), fmt(now - 86400, "%Y-%m-%d")
    sumh = lambda pred, i: sum(v[i] for a in agents for k, v in a["by_hour"].items() if pred(k))
    week = {fmt(now - d * 86400, "%Y-%m-%d") for d in range(7)}
    hourly = []
    for i in range(23, -1, -1):
        t = int(now - i * 3600) // 3600 * 3600
        k = fmt(t, "%Y-%m-%d %H")
        hourly.append(dict(t=t, tokens=sum(a["by_hour"].get(k, [0, 0])[0] for a in agents), cost=sum(a["by_hour"].get(k, [0, 0])[1] for a in agents)))
    daily = []
    for i in range(13, -1, -1):
        t = now - i * 86400
        k = fmt(t, "%Y-%m-%d")
        daily.append(dict(t=int(t) // 86400 * 86400 + 43200, tokens=sumh(lambda x: x[:10] == k, 0), cost=sumh(lambda x: x[:10] == k, 1)))
    roles, models = {}, {}
    for a in agents:
        roles[a["role"]] = roles.get(a["role"], 0) + sum(a["tok"])
        for f, v in a["by_model"].items():
            m = models.setdefault(f, [0, 0.0]); m[0] += v[0]; m[1] += v[1]
    # tasks merged today and cycle time (first agent start for the task id -> merge commit)
    first_start = {}
    for a in agents:
        if a["task"] and a["start"]:
            first_start[a["task"]] = min(first_start.get(a["task"], a["start"]), a["start"])
    merges = git_merges(repo, now)
    merged_today = sum(1 for ts, _ in merges if fmt(ts, "%Y-%m-%d") == today)
    cyc = cycle_times(first_start, merges, now)
    visible = sorted(agents, key=lambda a: -a["mtime"])[:300]
    strip = lambda a: {k: v for k, v in a.items() if k not in ("by_hour", "by_model")}
    return dict(
        now=now, repo=repo, error=err,
        kpis=dict(running=sum(a["status"] in ("running", "stopping") for a in agents), sessions=sessions,
                  tokens_today=sumh(lambda k: k[:10] == today, 0), tokens_yesterday=sumh(lambda k: k[:10] == yday, 0),
                  cost_today=sumh(lambda k: k[:10] == today, 1), cost_week=sumh(lambda k: k[:10] in week, 1),
                  merged_today=merged_today, avg_cycle=sum(cyc) / len(cyc) if cyc else None),
        agents=[strip(a) for a in visible],
        charts=dict(roles=sorted(({"role": k, "tokens": v} for k, v in roles.items()), key=lambda x: -x["tokens"]),
                    hourly=hourly, daily=daily,
                    models=[dict(model=k, tokens=v[0], cost=v[1]) for k, v in sorted(models.items(), key=lambda x: -x[1][1]) if v[0]]),
        sprint=parse_sprint(repo), requests=inbox_read(ctrl), backlog=backlog_read(repo))


# ---------------------------------------------------------------- HTTP
def make_server(port, pdir, repo):
    token = secrets.token_urlsafe(24)
    ctrl = control_dir(repo)

    class H(BaseHTTPRequestHandler):
        def _send(self, code, body, ctype="application/json"):
            b = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype + "; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b)

        def _guard(self):
            p = self.server.server_address[1]
            hosts = (f"127.0.0.1:{p}", f"localhost:{p}")  # DNS rebinding defence
            if self.headers.get("Host") not in hosts:
                self._send(403, {"error": "bad host"}); return False
            o = self.headers.get("Origin")
            if o is not None and o not in [f"http://{h}" for h in hosts]:
                self._send(403, {"error": "bad origin"}); return False
            return True

        def do_GET(self):
            if not self._guard():
                return
            path = self.path.split("?")[0]
            if path == "/":
                self._send(200, PAGE.replace("__TOKEN__", token).encode(), "text/html")
            elif path == "/api/state":
                self._send(200, build_state(pdir, repo))
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self):
            if not self._guard():
                return
            try:
                tok_ok = secrets.compare_digest(self.headers.get("X-Dashboard-Token") or "", token)
            except TypeError:  # non-ASCII header
                tok_ok = False
            if not tok_ok:
                return self._send(403, {"error": "missing or bad token"})
            try:
                n = int(self.headers.get("Content-Length") or 0)
                if n < 0:
                    raise ValueError("bad Content-Length")
                if n > 16384:
                    return self._send(413, {"error": "body too large"})
                d = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(d, dict):
                    raise ValueError("body must be an object")
                if self.path == "/api/assign":
                    self._send(200, inbox_append(ctrl, d.get("task"), d.get("note", "")))
                elif self.path == "/api/backlog":
                    op = d.get("op")
                    if op not in ("add", "edit", "delete"):
                        raise ValueError("invalid op")
                    self._send(200, backlog_change(repo, op, d))
                elif self.path == "/api/stop":
                    stop_agent(ctrl, d.get("agentId"))
                    self._send(200, {"ok": True})
                else:
                    self._send(404, {"error": "not found"})
            except (ValueError, TypeError) as ex:
                self._send(400, {"error": str(ex)})
            except OSError as ex:
                self._send(500, {"error": str(ex.strerror or ex)})

        def log_message(self, *args):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    srv.token = token
    return srv


# ---------------------------------------------------------------- page
PAGE = r"""<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent dashboard</title>
<script>try{document.documentElement.dataset.theme=localStorage.theme==='light'?'light':'dark'}catch(e){}</script>
<style>
:root[data-theme=dark]{--bg:#0f1115;--surface:#171a21;--surface-2:#1f232c;--border:#2a2f3a;--text:#e6e8ee;--muted:#9aa3b2;--accent:#6ea8fe;--ok:#4ade80;--warn:#fbbf24;--err:#f87171;--shadow:none;
--r-project-manager:#a78bfa;--r-frontend-engineer:#38bdf8;--r-backend-engineer:#34d399;--r-reviewer:#fbbf24;--r-designer:#f472b6;--r-sprinter:#fb923c;--r-general-purpose:#94a3b8;--m-opus:#a78bfa;--m-sonnet:#38bdf8;--m-haiku:#34d399;--m-other:#94a3b8}
:root[data-theme=light]{--bg:#f5f6f8;--surface:#fff;--surface-2:#eef0f4;--border:#d8dce4;--text:#14171f;--muted:#4b5565;--accent:#1d5fd1;--ok:#17803d;--warn:#9a6700;--err:#b42318;--shadow:0 1px 2px #0001;
--r-project-manager:#6d44d1;--r-frontend-engineer:#0369a1;--r-backend-engineer:#047857;--r-reviewer:#a16207;--r-designer:#be185d;--r-sprinter:#c2410c;--r-general-purpose:#475569;--m-opus:#6d44d1;--m-sonnet:#0369a1;--m-haiku:#047857;--m-other:#475569}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--text);font:13px/20px system-ui,-apple-system,"Segoe UI",sans-serif}
.mono,.num{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}
.meta{font-size:12px;line-height:16px;color:var(--muted)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button,select,input,textarea{font:inherit;color:var(--text);background:var(--surface-2);border:1px solid var(--border);border-radius:6px;padding:4px 10px;min-height:32px}
button{cursor:pointer}button[disabled],button[aria-disabled=true]{opacity:.5;cursor:not-allowed}
button[aria-pressed=true]{border-color:var(--accent)}
header{position:sticky;top:0;z-index:5;height:56px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;padding:0 24px}
header h1{font-size:16px;margin:0}header div{display:flex;gap:12px;align-items:center}
#dot{width:8px;height:8px;border-radius:50%;background:var(--ok)}
main{max-width:1440px;margin:0 auto;padding:24px;display:flex;flex-direction:column;gap:24px}
h2{font-size:14px;line-height:20px;font-weight:600;margin:0 0 12px;padding-bottom:8px;border-bottom:1px solid var(--border)}
.two>.card{min-width:0}.card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:16px;box-shadow:var(--shadow);min-width:0}
.grid{display:grid;gap:16px;grid-template-columns:repeat(12,1fr)}
#banner{border:1px solid var(--err);border-left:4px solid var(--err);border-radius:10px;padding:12px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between}
.stale main>section:not(#bannerwrap){opacity:.7}
#kpis{display:grid;gap:16px;grid-template-columns:repeat(5,1fr)}
.kpi{min-height:88px;padding:12px 16px}.kpi b{display:block;font-size:28px;line-height:32px;font-weight:600}
#live{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}
.lc{border-left:4px solid var(--rc);display:flex;flex-direction:column;gap:8px}
.lc .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.lc .dur{font-size:20px;line-height:24px}
.lc .tool{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.empty{border:1px dashed var(--border);border-radius:10px;padding:16px;text-align:center}
.badge{display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 8px;border-radius:10px;background:var(--surface-2);white-space:nowrap}
.badge i{width:6px;height:6px;border-radius:50%;background:var(--rc)}
.chip{white-space:nowrap}.chip.running{color:var(--ok)}.chip.finished{color:var(--muted)}.chip.stopping{color:var(--warn)}.chip.failed{color:var(--err)}
.chip.running::first-line{animation:pulse 1.4s infinite}@keyframes pulse{50%{opacity:.4}}
.meter{display:flex;height:6px;border-radius:3px;overflow:hidden;background:var(--surface-2)}.meter span{display:block;height:100%}
.t0{background:var(--accent)}.t1{background:var(--ok)}.t2{background:var(--warn)}.t3{background:var(--muted)}
.actions{display:flex;justify-content:flex-end;gap:8px;align-items:center;flex-wrap:wrap}.err{color:var(--err)}.warn{color:var(--warn)}
.charts{display:grid;gap:16px;grid-template-columns:repeat(12,minmax(0,1fr))}.charts>.card{min-height:240px}
.c5{grid-column:span 5}.c7{grid-column:span 7}.c12{grid-column:span 12}.c4{grid-column:span 4}
svg{width:100%;height:auto;display:block;overflow:visible}svg text{fill:var(--muted);font-size:11px}
.seg{display:inline-flex;gap:0}.seg button{border-radius:0}.seg button:first-child{border-radius:6px 0 0 6px}.seg button:last-child{border-radius:0 6px 6px 0}
#tip{position:fixed;z-index:20;pointer-events:none;background:var(--surface-2);border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:12px;display:none;max-width:320px}
.tl{overflow-x:auto}
table{border-collapse:collapse;width:100%}th,td{padding:8px;text-align:left;border-bottom:1px solid var(--border);vertical-align:middle}
td.r,th.r{text-align:right}th button{border:0;background:none;padding:0;min-height:0;font-weight:600}
#recent tbody tr{height:40px}.trunc{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center}
.steps{display:flex;gap:8px;align-items:center}.steps span{white-space:nowrap}.steps .on{color:var(--text);font-weight:600}
.req{padding:8px 0;border-bottom:1px solid var(--border)}
.two{display:grid;gap:16px;grid-template-columns:7fr 5fr}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.loading .kpi b,.loading .charts .card>*:not(h2),.loading #recent{visibility:hidden}
.loading .kpi,.loading .charts .card{background:linear-gradient(90deg,var(--surface-2),var(--surface),var(--surface-2));background-size:200% 100%;animation:sh 1.4s infinite}
@keyframes sh{to{background-position:-200% 0}}
a{color:var(--accent)}.tabs{display:flex;gap:4px}.tabs button[aria-selected=true]{border-color:var(--accent);font-weight:600}
.bl-form{display:grid;gap:8px}.bl-form label{display:flex;flex-direction:column;gap:2px}.bl-form textarea{width:100%;resize:vertical}
.bl-row{display:flex;gap:8px;flex-wrap:wrap}.bl-row label{flex:1 1 120px}
.bl-item{padding:8px 0;border-bottom:1px solid var(--border)}.bl-text{white-space:pre-wrap;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media (max-width:1100px){#kpis{grid-template-columns:repeat(3,1fr)}.charts>.card{grid-column:span 12}.two{grid-template-columns:1fr}}
@media (max-width:640px){main{padding:16px}header{padding:0 16px}#kpis{grid-template-columns:repeat(2,1fr)}#live{grid-template-columns:1fr}
button,select,input{min-height:40px}.tl svg{min-width:600px}
header{flex-wrap:wrap;height:auto;min-height:56px;gap:8px;padding-top:8px;padding-bottom:8px}#recent thead{display:none}#recent tr,#recent td{display:block}#recent tbody tr{height:auto;padding:8px 0;border-bottom:1px solid var(--border)}
#recent td{border:0;padding:2px 0;text-align:left}#recent td::before{content:attr(data-l) ": ";color:var(--muted);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}}
</style></head><body class="loading">
<header><h1>Agent dashboard</h1><div class="tabs" role="tablist"><button role="tab" id="tab-dash" aria-selected="true">Dashboard</button><button role="tab" id="tab-bl" aria-selected="false">Backlog</button></div><div><span class="meta" id="upd">Loading…</span><span id="dot" title="refresh status"></span>
<button id="theme" aria-pressed="false">Dark theme</button></div></header>
<main id="dash">
<section id="bannerwrap"><div id="banner" role="alert" hidden><span id="bmsg"></span><button id="retry">Retry now</button></div></section>
<section aria-label="Key figures"><div id="kpis">
<div class="card kpi"><span class="meta">Running now</span><b id="k-run"></b><span class="meta" id="s-run"></span></div>
<div class="card kpi"><span class="meta">Tokens today</span><b id="k-tok"></b><span class="meta" id="s-tok"></span></div>
<div class="card kpi"><span class="meta">Est. cost today</span><b id="k-cost"></b><span class="meta" id="s-cost"></span></div>
<div class="card kpi"><span class="meta">Tasks merged today</span><b id="k-mer"></b><span class="meta">from origin/main</span></div>
<div class="card kpi"><span class="meta">Avg cycle time</span><b id="k-cyc"></b><span class="meta">first start to merge, 14 days</span></div>
</div></section>
<section><h2>Live floor</h2><div id="live"></div><div id="livempty" class="empty" hidden></div></section>
<section class="charts">
<figure class="card c5" style="margin:0"><h2 style="border:0;padding:0">Tokens by role</h2><svg id="ch-roles" role="img" aria-label="Tokens by role"></svg><table class="sr-only" id="tb-roles"></table><figcaption class="meta">All time, all token kinds</figcaption></figure>
<figure class="card c7" style="margin:0"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px 12px;margin-bottom:12px"><h2 style="border:0;padding:0;margin:0">Tokens over time</h2>
<div class="seg" role="radiogroup" aria-label="Range"><button role="radio" aria-checked="true" data-r="hourly">Today (hourly)</button><button role="radio" aria-checked="false" data-r="daily">14 days (daily)</button></div></div>
<svg id="ch-time" tabindex="0" role="img" aria-label="Tokens over time, use arrow keys to inspect"></svg><figcaption class="meta">Hover or use arrow keys for values (est. cost)</figcaption></figure>
<figure class="card c12" style="margin:0"><h2 style="border:0;padding:0">Timeline, last 24 h</h2><div class="tl"><svg id="ch-tl" aria-label="Agent timeline"></svg></div><figcaption class="meta">One row per role; hatched edge means still running</figcaption></figure>
<figure class="card c4" style="margin:0"><h2 style="border:0;padding:0">Est. cost by model</h2><svg id="ch-model" role="img" aria-label="Cost by model"></svg><table id="tb-model"></table></figure>
</section>
<section class="two"><div class="card"><h2>Sprint <span class="meta" id="sprintname"></span></h2><div id="sprintempty" class="meta" hidden>No active sprint found</div>
<div style="overflow-x:auto"><table id="sprint"><thead><tr><th>Id</th><th>Title</th><th>Owner</th><th>Depends on</th><th></th></tr></thead></table></div></div>
<div class="card"><h2>Requests</h2><div id="reqs"></div><div id="reqempty" class="meta">No requests yet</div></div></section>
<section class="card"><h2>Recent agents</h2>
<div class="filters"><select id="f-role" aria-label="Role"><option value="">All roles</option></select><input id="f-task" placeholder="Task id" aria-label="Task contains">
<span id="f-chips"></span></div>
<table id="recent"><thead><tr id="rhead"></tr></thead><tbody id="rbody"></tbody></table>
<p><button id="more" hidden>Show more</button></p></section>
</main>
<main id="blmain" hidden>
<section class="card"><h2>Add to backlog</h2><form id="bl-add" class="bl-form"></form></section>
<section><p class="meta" id="bl-hint">Picked up the next time the PM runs.</p><div id="bl-list"></div></section>
</main>
<div id="tip" role="tooltip"></div><div class="sr-only" aria-live="polite" id="live-ann"></div>
<script>
const TOKEN="__TOKEN__";
const ROLES=['project-manager','frontend-engineer','backend-engineer','reviewer','designer','sprinter','general-purpose'];
const $=s=>document.querySelector(s);
function h(t,a,...k){const e=document.createElement(t);for(const[n,v]of Object.entries(a||{})){if(n==='class')e.className=v;else if(n.startsWith('on'))e.addEventListener(n.slice(2),v);else if(v===true)e.setAttribute(n,'');else if(v!==false&&v!=null)e.setAttribute(n,v)}for(const c of k.flat())if(c!=null)e.append(c);return e}
function sv(t,a,txt){const e=document.createElementNS('http://www.w3.org/2000/svg',t);for(const[n,v]of Object.entries(a||{}))e.setAttribute(n,v);if(txt!=null)e.textContent=txt;return e}
const T=(el,v)=>{v=String(v);if(el.textContent!==v)el.textContent=v};
const A=(el,n,v)=>{if(el.getAttribute(n)!==String(v))el.setAttribute(n,v)};
const rc=r=>ROLES.includes(r)?`var(--r-${r})`:'var(--r-general-purpose)';
const mc=m=>`var(--m-${['opus','sonnet','haiku'].includes(m)?m:'other'})`;
function fTok(n){if(n==null)return'-';if(n<1000)return String(Math.round(n));const u=[[1e9,'B'],[1e6,'M'],[1e3,'k']];for(const[d,s]of u)if(n>=d)return(n/d).toFixed(1).replace(/\.0$/,'')+s}
const fCost=c=>c==null?'-':c>0&&c<0.01?'<$0.01':'$'+c.toFixed(2);
function fDur(s){if(s==null||isNaN(s))return'-';s=Math.max(0,Math.floor(s));const hh=Math.floor(s/3600),m=Math.floor(s%3600/60);return hh?`${hh}h ${String(m).padStart(2,'0')}m`:m?`${m}m ${String(s%60).padStart(2,'0')}s`:`${s}s`}
function fTime(t){if(!t)return'-';const d=new Date(t*1000),hm=d.toTimeString().slice(0,5);return d.toDateString()===new Date().toDateString()?hm:d.toLocaleDateString('en',{month:'short',day:'numeric'})+' '+hm}
const ago=s=>fDur(s)+' ago';
function sync(parent,items,key,make,upd){const map=parent._m||(parent._m=new Map());const seen=new Set();let prev=null;
for(const it of items){const k=key(it);seen.add(k);let el=map.get(k);if(!el){el=make(it);map.set(k,el)}upd(el,it);const want=prev?prev.nextSibling:parent.firstChild;if(want!==el)parent.insertBefore(el,want);prev=el}
for(const[k,el]of map)if(!seen.has(k)){el.remove();map.delete(k)}}
async function post(url,body){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Dashboard-Token':TOKEN},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j}
const ann=m=>{$('#live-ann').textContent=m};
const tip=$('#tip');
function showTip(txt,x,y){tip.textContent=txt;tip.style.display='block';tip.style.left=Math.min(x+12,innerWidth-330)+'px';tip.style.top=(y+12)+'px'}
const hideTip=()=>{tip.style.display='none'};
function tipFor(el,txt){const f=()=>{const r=el.getBoundingClientRect();showTip(txt,r.left,r.bottom)};el.addEventListener('mouseenter',e=>showTip(txt,e.clientX,e.clientY));el.addEventListener('mousemove',e=>showTip(txt,e.clientX,e.clientY));el.addEventListener('mouseleave',hideTip);el.addEventListener('focus',f);el.addEventListener('blur',hideTip)}
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip()});

let S=null,range='hourly',lastOk=0,fails=0,prevRun=new Map();
const ui={sort:{k:'start',dir:-1},shown:25,status:new Set(),stopSince:{}};

/* theme */
function theme(){const l=document.documentElement.dataset.theme==='light';$('#theme').setAttribute('aria-pressed',l);T($('#theme'),l?'Light theme':'Dark theme')}
$('#theme').onclick=()=>{const l=document.documentElement.dataset.theme!=='light';document.documentElement.dataset.theme=l?'light':'dark';try{localStorage.theme=l?'light':'dark'}catch(e){}theme()};theme();

/* live floor */
function makeLive(a){
 const chip=h('span',{class:'chip'}),dur=h('span',{class:'dur mono'}),tool=h('div',{class:'tool'}),meter=h('div',{class:'meter',role:'img'},[0,1,2,3].map(i=>h('span',{class:'t'+i}))),nums=h('div',{class:'meta mono'});
 const msg=h('span',{class:'warn',role:'alert'}),stop=h('button',{},'Stop'),confirm=h('span',{hidden:true},'Stop this agent? ');
 const yes=h('button',{},'Confirm stop'),no=h('button',{},'Cancel');confirm.append(yes,' ',no);
 const el=h('article',{class:'card lc'},h('div',{class:'row'},h('span',{class:'badge'},h('i'),h('span',{class:'rn'})),h('span',{class:'mono tk'}),chip),
  h('div',{class:'meta mm'}),dur,h('div',{},h('b',{class:'mono tn'}),' ',tool),meter,nums,h('div',{class:'actions'},msg,stop,confirm));
 el.style.setProperty('--rc',rc(a.role));el._r={chip,dur,tool,meter,nums,msg,stop,confirm,yes,no,mm:el.querySelector('.mm'),tk:el.querySelector('.tk'),rn:el.querySelector('.rn'),tn:el.querySelector('.tn')};
 const close=()=>{confirm.hidden=true;stop.hidden=false;stop.focus()};
 stop.onclick=()=>{stop.hidden=true;confirm.hidden=false;yes.focus()};no.onclick=close;
 confirm.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 yes.onclick=async()=>{yes.disabled=no.disabled=true;try{await post('/api/stop',{agentId:el._id});ui.stopSince[el._id]=Date.now();ann('Stop confirmed for '+(el._task||el._id));T(msg,'');confirm.hidden=true;stop.hidden=false;stop.disabled=true;T(chip,'◌ stopping…');chip.className='chip stopping'}
  catch(x){T(msg,'Stop failed: '+x.message);confirm.hidden=true;stop.hidden=false}finally{yes.disabled=no.disabled=false}};
 return el}
function updLive(el,a){const r=el._r;el._id=a.id;el._start=a.start;el._task=a.task;
 T(r.rn,a.role);T(r.tk,a.task||a.desc||'-');T(r.mm,`${a.model||'-'} · started ${fTime(a.start)}`);
 const st=a.status;if(st==='stopping'&&!ui.stopSince[a.id])ui.stopSince[a.id]=Date.now();
 T(r.chip,st==='stopping'?'◌ stopping…':'● running');r.chip.className='chip '+st;
 const late=st==='stopping'&&Date.now()-ui.stopSince[a.id]>30000;
 T(r.msg,late?'Still stopping after 30s':(r.msg.textContent.startsWith('Stop failed')?r.msg.textContent:''));
 r.stop.disabled=st==='stopping'&&!late;T(r.stop,late?'Retry stop':'Stop');A(r.stop,'title',r.stop.disabled?'Stop already requested':'Stop this agent');
 const tk=a.tool?a.tool[0]+' '+a.tool[1]:'';if(r.tool._k!==tk){r.tool._k=tk;r.tool.textContent='';A(r.tool,'title',tk);if(a.tool)r.tool.append(h('b',{class:'mono'},a.tool[0]+' '),a.tool[1])}
 const tot=a.tok.reduce((x,y)=>x+y,0)||1;[...r.meter.children].forEach((s,i)=>{const w=(a.tok[i]/tot*100).toFixed(1)+'%';if(s.style.width!==w)s.style.width=w});
 T(r.nums,`in ${fTok(a.tok[0])} · out ${fTok(a.tok[1])} · cw ${fTok(a.tok[2])} · cr ${fTok(a.tok[3])} · est. ${fCost(a.cost)}`);
 A(r.meter,'aria-label',r.nums.textContent);T(r.dur,fDur(Date.now()/1000-a.start))}
setInterval(()=>{if(!S)return;const n=Date.now()/1000;for(const el of $('#live')._m?.values()||[])if(el._start)T(el._r.dur,fDur(n-el._start));
 T($('#upd'),lastOk?'Updated '+fDur((Date.now()-lastOk)/1000)+' ago':'Loading…')},1000);

/* charts */
function barsChart(a){const svg=$('#ch-roles'),sig=JSON.stringify(a);if(svg._s===sig)return;svg._s=sig;svg.textContent='';
 if(!a.length){svg.setAttribute('viewBox','0 0 400 60');svg.append(sv('text',{x:200,y:34,'text-anchor':'middle'},'No data for this period'));return}
 const mx=Math.max(...a.map(x=>x.tokens))||1;svg.setAttribute('viewBox',`0 0 400 ${a.length*28}`);
 a.forEach((x,i)=>{const y=i*28,w=Math.max(2,x.tokens/mx*200);svg.append(sv('text',{x:0,y:y+14},x.role),sv('rect',{x:130,y,width:w,height:20,rx:3,fill:rc(x.role)}),sv('text',{x:136+w,y:y+14},fTok(x.tokens)))});
 const tb=$('#tb-roles');tb.textContent='';tb.append(h('tr',{},h('th',{},'Role'),h('th',{},'Tokens')),...a.map(x=>h('tr',{},h('td',{},x.role),h('td',{},fTok(x.tokens)))))}
let cur=0;
function timeChart(){const svg=$('#ch-time'),pts=S.charts[range],sig=range+JSON.stringify(pts);if(svg._s===sig)return;svg._s=sig;svg.textContent='';
 const W=600,H=200,P=36,mx=Math.max(...pts.map(p=>p.tokens),1);svg.setAttribute('viewBox',`0 0 ${W} ${H+24}`);
 if(!pts.some(p=>p.tokens)){svg.append(sv('text',{x:W/2,y:H/2,'text-anchor':'middle'},'No data for this period'));return}
 for(let i=0;i<=3;i++){const y=H-i*H/3.3;svg.append(sv('line',{x1:P,x2:W,y1:y,y2:y,stroke:'var(--border)'}),sv('text',{x:P-4,y:y+4,'text-anchor':'end'},fTok(mx*i/3.3)))}
 const X=i=>P+i*(W-P)/(pts.length-1),Y=v=>H-v/mx*H/3.3*3.3/1,line=pts.map((p,i)=>`${i?'L':'M'}${X(i).toFixed(1)} ${Y(p.tokens/1).toFixed(1)}`).join('');
 svg.append(sv('path',{d:line+`L${X(pts.length-1)} ${H}L${P} ${H}Z`,fill:'var(--accent)','fill-opacity':.15}),sv('path',{d:line,fill:'none',stroke:'var(--accent)','stroke-width':2}));
 const lab=p=>{const d=new Date(p.t*1000);return range==='hourly'?d.toTimeString().slice(0,2)+':00':d.toLocaleDateString('en',{month:'short',day:'numeric'})};
 pts.forEach((p,i)=>{if(i%(range==='hourly'?4:3)===0)svg.append(sv('text',{x:X(i),y:H+16,'text-anchor':'middle'},lab(p)))});
 const cross=sv('line',{y1:0,y2:H,stroke:'var(--accent)','stroke-opacity':.6,visibility:'hidden'}),dot=sv('circle',{r:4,fill:'var(--accent)',visibility:'hidden'});svg.append(cross,dot);
 const show=(i,ev)=>{i=Math.max(0,Math.min(pts.length-1,i));cur=i;const p=pts[i];A(cross,'x1',X(i));A(cross,'x2',X(i));A(dot,'cx',X(i));A(dot,'cy',Y(p.tokens));cross.setAttribute('visibility','visible');dot.setAttribute('visibility','visible');
  const txt=`${lab(p)} · ${fTok(p.tokens)} tokens · est. ${fCost(p.cost)}`;if(ev)showTip(txt,ev.clientX,ev.clientY);else{const r=svg.getBoundingClientRect();showTip(txt,r.left+X(i)/W*r.width,r.top+40)}};
 const off=()=>{cross.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden');hideTip()};
 svg.onmousemove=e=>{const r=svg.getBoundingClientRect();show(Math.round(((e.clientX-r.left)/r.width*W-P)/(W-P)*(pts.length-1)),e)};svg.onmouseleave=off;svg.onblur=off;
 svg.onkeydown=e=>{if(e.key==='ArrowLeft'){show(cur-1);e.preventDefault()}else if(e.key==='ArrowRight'){show(cur+1);e.preventDefault()}else if(e.key==='Escape')off()}}
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{range=b.dataset.r;document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-checked',x===b));if(S)timeChart()});
function timelineChart(){const svg=$('#ch-tl'),now=S.now,t0=now-86400;const ag=S.agents.filter(a=>a.start&&(a.last||a.start)>t0&&a.start<=now);const sig=JSON.stringify(ag.map(a=>[a.id,a.start,a.last,a.status,a.tok]))+Math.floor(now/60);
 if(svg._s===sig)return;svg._s=sig;svg.textContent='';const roles=[...new Set(ag.map(a=>a.role))].sort(),L=120,W=1000,RH=28;
 if(!ag.length){svg.setAttribute('viewBox','0 0 1000 60');svg.append(sv('text',{x:500,y:34,'text-anchor':'middle'},'No data for this period'));return}
 svg.setAttribute('viewBox',`0 0 ${W} ${roles.length*RH+24}`);const X=t=>L+(t-t0)/86400*(W-L);
 for(let i=0;i<=8;i++){const x=L+i*(W-L)/8;svg.append(sv('line',{x1:x,x2:x,y1:0,y2:roles.length*RH,stroke:'var(--border)'}),sv('text',{x,y:roles.length*RH+16,'text-anchor':'middle'},new Date((t0+i*10800)*1000).toTimeString().slice(0,5)))}
 roles.forEach((r,i)=>svg.append(sv('text',{x:0,y:i*RH+18},r)));
 ag.forEach(a=>{const live=a.status==='running'||a.status==='stopping',e=live?now:a.last||a.start,x=X(Math.max(a.start,t0)),w=Math.max(8,X(e)-x),y=roles.indexOf(a.role)*RH+4;
  const lab=`${a.role} ${a.task||''}, ${fTime(a.start).slice(-5)} to ${live?'now':fTime(e).slice(-5)}, ${fTok(a.tok.reduce((p,q)=>p+q,0))} tokens`;
  const r=sv('rect',{x,y,width:w,height:20,rx:2,fill:rc(a.role),tabindex:0,role:'img','aria-label':lab});svg.append(r);tipFor(r,lab);
  if(live)svg.append(sv('rect',{x:x+w-4,y,width:4,height:20,fill:'var(--surface)','fill-opacity':.6,'pointer-events':'none'}))});
 svg.append(sv('line',{x1:X(now),x2:X(now),y1:0,y2:roles.length*RH,stroke:'var(--accent)','stroke-width':2}),sv('text',{x:X(now),y:-4,'text-anchor':'end'},'now'))}
function modelChart(m){const svg=$('#ch-model'),sig=JSON.stringify(m);if(svg._s===sig)return;svg._s=sig;svg.textContent='';const tb=$('#tb-model');tb.textContent='';
 const tc=m.reduce((s,x)=>s+x.cost,0),tt=m.reduce((s,x)=>s+x.tokens,0);svg.setAttribute('viewBox','0 0 300 20');
 if(!m.length){svg.append(sv('text',{x:150,y:14,'text-anchor':'middle'},'No data for this period'));return}
 let x=0;m.forEach(v=>{const w=tc?v.cost/tc*300:300/m.length;svg.append(sv('rect',{x,y:0,width:w,height:16,fill:mc(v.model)}));x+=w});
 tb.append(h('tr',{},...['Model','Tokens','Est. $','%'].map(t=>h('th',{class:t==='Model'?'':'r'},t))),...m.map(v=>h('tr',{},h('td',{},h('span',{class:'badge'},h('i',{style:`background:${mc(v.model)}`}),v.model)),h('td',{class:'r num'},fTok(v.tokens)),h('td',{class:'r num'},fCost(v.cost)),h('td',{class:'r num'},(tc?v.cost/tc*100:tt?v.tokens/tt*100:0).toFixed(0)+'%'))))}

/* sprint + requests */
function openReq(task){return S.requests.slice().reverse().find(r=>r.task===task&&(r.status==='queued'||r.status==='picked'))}
function makeSprint(t){const tb=h('tbody',{}),form=h('tr',{hidden:true}),ta=h('textarea',{maxlength:280,rows:2,'aria-label':'Note',style:'width:100%'}),cnt=h('span',{class:'meta'},'0/280'),err=h('div',{class:'err',role:'alert'});
 const q=h('button',{},'Queue request'),c=h('button',{},'Cancel'),btn=h('button',{},'Assign'),cell=h('td',{},btn),chip=h('span',{class:'chip'});
 ta.oninput=()=>T(cnt,ta.value.length+'/280');
 const close=()=>{form.hidden=true;btn.focus()};btn.onclick=()=>{form.hidden=false;ta.focus()};c.onclick=close;form.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 q.onclick=async()=>{q.disabled=true;T(err,'');try{await post('/api/assign',{task:t.id,note:ta.value});ta.value='';T(cnt,'0/280');form.hidden=true;ann(`Request for ${t.id} queued`);poll()}catch(x){T(err,'Assign failed: '+x.message)}finally{q.disabled=false}};
 const main=h('tr',{},h('td',{class:'mono',style:'white-space:nowrap'},t.id),h('td',{},t.title),h('td',{},h('span',{class:'badge'},h('i'),t.owner||'-')),h('td',{class:'mono'},t.depends.join(', ')||'-'),cell);
 form.append(h('td',{colspan:5},ta,h('div',{class:'actions'},err,cnt,q,c)));tb.append(main,form);tb._r={btn,cell,chip,main};
 main.querySelector('.badge').style.setProperty('--rc',rc(({backend:'backend-engineer',frontend:'frontend-engineer'})[(t.owner||'').toLowerCase()]||(t.owner||'')));return tb}
function updSprint(tb,t){const r=tb._r,q=openReq(t.id);if(q){if(r.btn.parentNode)r.btn.replaceWith(r.chip);T(r.chip,q.status==='picked'?'▣ Picked up':'□ Queued');r.chip.className='chip '+(q.status==='picked'?'running':'stopping')}else if(!r.btn.parentNode)r.chip.replaceWith(r.btn)}
function steps(r){const o=['queued','picked','done'],i=o.indexOf(r.status);if(r.status==='rejected')return h('span',{class:'err'},'✕ Rejected'+(r.reason?': '+r.reason:''));
 return h('span',{class:'steps'},['Queued','Picked up','Done'].map((n,j)=>h('span',{class:j<=i?'on':''},(j<=i?'● ':'○ ')+n)))}
function makeReq(r){return h('div',{class:'req'},h('div',{},h('b',{class:'mono t'}),' ',h('span',{class:'meta n'})),h('div',{class:'st'}))}
function updReq(el,r){T(el.querySelector('.t'),r.task);T(el.querySelector('.n'),r.note);const sig=r.status+r.reason;if(el._s!==sig){if(el._s&&r.status!=='queued')ann(`Request for ${r.task} ${r.status}`);el._s=sig;const st=el.querySelector('.st');st.textContent='';st.append(steps(r))}}

/* backlog */
const BL={kinds:['bug','feature','change'],areas:['web','api','content','infra','tooling'],prios:['high','normal','low'],stat:['new','planning','planned','rejected']};
const ui2={editing:null,sig:''};
function blSel(label,opts,blank,val){const s=h('select',{'aria-label':label},blank?h('option',{value:''},'(none)'):null,opts.map(o=>h('option',{value:o},o)));s.value=val||(blank?'':opts[0]);return h('label',{},h('span',{class:'meta'},label),s)}
function blForm(it,done){const k=blSel('Kind',BL.kinds,false,it&&it.kind),a=blSel('Area',BL.areas,true,it&&it.area),p=blSel('Priority',BL.prios,true,it&&it.priority),
 ta=h('textarea',{rows:4,maxlength:2000,required:true,'aria-label':'Text'}),err=h('div',{class:'err',role:'alert'}),go=h('button',{type:'submit'},it?'Save':'Add');ta.value=it?it.text:'';
 const f=h('form',{class:'bl-form'},h('div',{class:'bl-row'},k,a,p),h('label',{},h('span',{class:'meta'},'Text'),ta),h('div',{class:'actions'},err,go));
 f.onsubmit=async e=>{e.preventDefault();go.disabled=true;T(err,'');try{await post('/api/backlog',{op:it?'edit':'add',id:it&&it.id,kind:k.querySelector('select').value,area:a.querySelector('select').value,priority:p.querySelector('select').value,text:ta.value});done(f)}catch(x){T(err,'Save failed: '+x.message)}finally{go.disabled=false}};
 return f}
function blItem(it){const ed=ui2.editing===it.id;
 const head=h('div',{class:'row'},h('span',{class:'badge'},it.kind),it.area?h('span',{class:'badge'},it.area):null,it.priority?h('span',{class:'badge'},it.priority):null,h('span',{class:'meta mono'},it.id+' · '+String(it.createdAt||'').slice(0,10)));
 const el=h('div',{class:'bl-item'},head);
 if(ed){const f=blForm(it,()=>{ui2.editing=null;ui2.sig='';poll()}),c=h('button',{type:'button'},'Cancel');c.onclick=()=>{ui2.editing=null;ui2.sig='';render()};f.querySelector('.actions').append(c);el.append(f);return el}
 el.append(h('div',{class:'bl-text'},it.text));
 if(it.note)el.append(h('div',{class:'meta'},'PM: '+it.note));
 const cs=(Array.isArray(it.cards)?it.cards:[]).map(c=>/^[A-Za-z0-9]{6,12}$/.test(c)?h('a',{href:'https://trello.com/c/'+c,target:'_blank',rel:'noopener'},c):h('span',{},String(c)));
 if(cs.length)el.append(h('div',{class:'meta'},'Cards: ',cs.flatMap((c,i)=>i?[', ',c]:[c])));
 if(it.status==='new'){const e=h('button',{},'Edit'),d=h('button',{},'Delete'),m=h('span',{class:'err',role:'alert'});
  e.onclick=()=>{ui2.editing=it.id;ui2.sig='';render()};
  d.onclick=async()=>{if(!confirm('Delete this item?'))return;try{await post('/api/backlog',{op:'delete',id:it.id});poll()}catch(x){T(m,'Delete failed: '+x.message)}};
  el.append(h('div',{class:'actions'},m,e,d))}
 return el}
function renderBacklog(){const l=S.backlog||[],sig=JSON.stringify(l)+ui2.editing;if(ui2.sig===sig)return;ui2.sig=sig;
 const box=$('#bl-list');box.textContent='';
 for(const st of BL.stat){const g=l.filter(i=>i.status===st).reverse();if(!g.length)continue;box.append(h('section',{class:'card',style:'margin-bottom:16px'},h('h2',{},st+' ('+g.length+')'),g.map(blItem)))}
 if(!l.length)box.append(h('div',{class:'empty'},'No backlog items yet'))}
{const f=blForm(null,x=>{x.querySelector('textarea').value='';ann('Backlog item added');poll()}),add=$('#bl-add');add.replaceChildren(...f.children);add.onsubmit=f.onsubmit}
function tab(b){const on=b==='bl';$('#dash').hidden=on;$('#blmain').hidden=!on;$('#tab-dash').setAttribute('aria-selected',!on);$('#tab-bl').setAttribute('aria-selected',on);try{localStorage.tab=b}catch(e){}}
$('#tab-dash').onclick=()=>tab('dash');$('#tab-bl').onclick=()=>tab('bl');try{if(localStorage.tab==='bl')tab('bl')}catch(e){}

/* recent table */
const COLS=[['role','Role'],['task','Task'],['model','Model'],['start','Started'],['dur','Duration','r'],['tool','Last action'],['tokens','Tokens','r'],['status','Status']];
const dur=a=>a.start&&a.last?a.last-a.start:null,tokOf=a=>a.tok.reduce((x,y)=>x+y,0);
const val=(a,k)=>k==='dur'?dur(a):k==='tokens'?tokOf(a):k==='tool'?(a.tool?a.tool[1]:''):a[k];
function head(){const tr=$('#rhead');COLS.forEach(([k,n,c])=>{const b=h('button',{},n),th=h('th',{class:c||'','aria-sort':'none','data-k':k},b);b.onclick=()=>{ui.sort={k,dir:ui.sort.k===k?-ui.sort.dir:(k==='start'?-1:1)};render()};tr.append(th)})}head();
['running','finished','failed'].forEach(s=>{const b=h('button',{'aria-pressed':false},s);b.onclick=()=>{ui.status.has(s)?ui.status.delete(s):ui.status.add(s);b.setAttribute('aria-pressed',ui.status.has(s));render()};$('#f-chips').append(b,' ')});
$('#f-role').onchange=$('#f-task').oninput=()=>{ui.shown=25;render()};$('#more').onclick=()=>{ui.shown+=25;render()};
function makeRow(){const tr=h('tr',{});COLS.forEach(([k,n,c])=>tr.append(h('td',{class:(c||'')+(['dur','tokens'].includes(k)?' num':''),'data-l':n})));return tr}
function updRow(tr,a){const c=tr.children,chip=a.status==='running'?'● running':a.status==='failed'?'✕ failed':a.status==='stopping'?'◌ stopping…':'✓ finished';
 T(c[0],a.role);c[0].style.borderLeft='4px solid '+rc(a.role);T(c[1],a.task||a.desc||'-');c[1].className='mono';T(c[2],a.model||'-');T(c[3],fTime(a.start));T(c[4],fDur(dur(a)));
 T(c[5],a.tool?a.tool[0]+' '+a.tool[1]:'-');c[5].className='trunc';A(c[5],'title',a.tool?a.tool[0]+' '+a.tool[1]:'');T(c[6],fTok(tokOf(a))+' · '+fCost(a.cost));T(c[7],chip);c[7].className='chip '+a.status}

function render(){if(!S)return;document.body.classList.remove('loading');const k=S.kpis,ag=S.agents,live=ag.filter(a=>a.status==='running'||a.status==='stopping'&&a.stoppable);
 T($('#k-run'),k.running);T($('#s-run'),`${k.sessions} sessions, ${ag.filter(a=>a.sub).length} subagents`);T($('#k-tok'),fTok(k.tokens_today));
 const d=k.tokens_yesterday?Math.round((k.tokens_today/k.tokens_yesterday-1)*100):null;T($('#s-tok'),d==null?'no data yesterday':`vs yesterday ${d>=0?'▲ +':'▼ '}${d}%`);
 T($('#k-cost'),fCost(k.cost_today));T($('#s-cost'),'week est. '+fCost(k.cost_week));T($('#k-mer'),k.merged_today);T($('#k-cyc'),fDur(k.avg_cycle));
 const b=$('#banner');b.hidden=!S.error;document.body.classList.toggle('stale',!!S.error);if(S.error)T($('#bmsg'),`${S.error}. Showing data from ${fTime(lastOk/1000)}.`);
 /* live */
 const lv=ag.filter(a=>a.status==='running'||a.status==='stopping').sort((x,y)=>(x.start||0)-(y.start||0));
 sync($('#live'),lv,a=>a.id,makeLive,updLive);
 const le=$('#livempty');le.hidden=lv.length>0;if(!lv.length){const f=ag.filter(a=>a.last).sort((x,y)=>y.last-x.last)[0];T(le,'No agents running'+(f?' · last agent finished '+ago(S.now-f.last):' · no agents yet'))}
 const cur=new Map(lv.map(a=>[a.id,a]));for(const[id,a]of cur)if(prevRun.size&&!prevRun.has(id))ann('Agent started: '+(a.task||a.role));for(const[id,a]of prevRun)if(!cur.has(id)){ann('Agent finished: '+(a.task||a.role));delete ui.stopSince[id]}prevRun=cur;
 /* charts */
 barsChart(S.charts.roles);timeChart();timelineChart();modelChart(S.charts.models);
 /* sprint */
 const sp=S.sprint;$('#sprintempty').hidden=!!sp;$('#sprint').hidden=!sp;T($('#sprintname'),sp?sp.file:'');
 sync($('#sprint'),sp?sp.tasks:[],t=>t.id,makeSprint,updSprint);
 sync($('#reqs'),S.requests.slice().reverse(),r=>r.id,makeReq,updReq);$('#reqempty').hidden=S.requests.length>0;
 renderBacklog();
 /* recent */
 const rs=$('#f-role'),roles=[...new Set(ag.map(a=>a.role))].sort();if(rs._o!==roles.join()){rs._o=roles.join();const v=rs.value;rs.length=1;roles.forEach(r=>rs.append(h('option',{value:r},r)));rs.value=v}
 const tf=$('#f-task').value.trim().toLowerCase();let rows=ag.filter(a=>(!rs.value||a.role===rs.value)&&(!tf||(a.task||'').toLowerCase().includes(tf))&&(!ui.status.size||ui.status.has(a.status==='stopping'?'running':a.status)));
 const{k:sk,dir}=ui.sort;rows.sort((x,y)=>{const p=val(x,sk),q=val(y,sk);return(p==null?-1:q==null?1:p<q?-1:p>q?1:0)*dir});
 document.querySelectorAll('#rhead th').forEach(th=>A(th,'aria-sort',th.dataset.k===sk?(dir>0?'ascending':'descending'):'none'));
 sync($('#rbody'),rows.slice(0,ui.shown),a=>a.id,makeRow,updRow);$('#more').hidden=rows.length<=ui.shown}

async function poll(){if(document.hidden)return;try{const r=await fetch('/api/state');if(!r.ok)throw new Error('HTTP '+r.status);S=await r.json();S._fetched=Date.now()/1000;lastOk=Date.now();fails=0;$('#dot').style.background='var(--ok)';render()}
 catch(x){fails++;$('#dot').style.background='var(--err)';if(S){S.error="Can't reach the dashboard server: "+x.message;render()}else{document.body.classList.remove('loading');$('#banner').hidden=false;T($('#bmsg'),"Can't reach the dashboard server: "+x.message)}}}
$('#retry').onclick=poll;
(function loop(){poll().finally(()=>setTimeout(loop,fails>=3?15000:5000))})();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
</script></body></html>"""


# ---------------------------------------------------------------- self-test
def self_test():
    import http.client, io
    now = 1_800_000_000.0
    iso = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    A = lambda i, mid, out, t, model="claude-sonnet-x": json.dumps({"type": "assistant", "timestamp": iso(t), "message": {
        "id": mid, "model": model, "usage": {"input_tokens": i, "output_tokens": out, "cache_creation_input_tokens": 1, "cache_read_input_tokens": 2},
        "content": [{"type": "tool_use", "name": "Bash", "input": {"command": "ls   -la"}}]}})
    lines = [json.dumps({"type": "user", "timestamp": iso(now), "message": {"role": "user", "content": "Task S03-T26 secret"}}),
             A(10, "a", 5, now + 1), A(10, "a", 7, now + 2), "{not json", json.dumps({"type": "weird"}), A(1, "b", 1, now + 3)]
    bad = [  # wrong field types must be skipped, never crash
        json.dumps({"type": "assistant", "timestamp": 5, "message": {"id": "x", "usage": {"input_tokens": "abc"}}}),
        json.dumps({"type": "assistant", "message": "str"}), json.dumps({"type": "assistant", "message": {"usage": [1], "content": 7}}),
        json.dumps({"type": "user", "message": {"content": [1, None]}}), "[1,2]", json.dumps({"type": "assistant", "message": {"id": "y", "usage": {"output_tokens": {}}, "content": [{"type": "tool_use", "name": 3}]}})]
    s = parse_lines(bad + lines)
    assert s["tok"] == [11, 8, 2, 4], s["tok"]  # duplicate id "a" counted once (latest); bad lines skipped
    assert s["prompt_task"] == "S03-T26" and s["tool"] == ("Bash", "ls -la") and s["model"] == "claude-sonnet-x"
    # cost: 1M input + 1M output on opus = 15 + 75
    assert abs(cost_of([10**6, 10**6, 0, 0], "claude-opus-4") - 90) < 1e-9 and family("claude-haiku-4") == "haiku" and family("x") == "other"
    assert abs(s["cost"] - cost_of([11, 8, 2, 4], "claude-sonnet-x")) < 1e-12
    # secret masking
    m = mask("curl -H 'Authorization: Bearer abc.def' API_KEY=hunter2 TOKEN=zz PASSWORD=p SECRET=s sk-ant-abcdef12345 ok=1")
    assert all(x not in m for x in ("abc.def", "hunter2", "zz", "=p ", "=s ", "abcdef12345")) and "ok=1" in m and "API_KEY=***" in m, m
    m = mask("git clone https://bob:pw123@host/x.git api_key: s3cr3t ghp_abcdefgh12345 github_pat_11AAAA_bbbbbbbb")
    assert all(x not in m for x in ("pw123", "s3cr3t", "abcdefgh12345", "11AAAA")) and "bob" not in m and "host/x.git" in m, m
    # hook command in .claude/settings.json: v1 script (no hook mode) must never block
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    try:
        cmd = json.load(open(os.path.join(root, ".claude", "settings.json")))["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
        v1 = subprocess.run(["git", "-C", root, "show", "origin/main:tools/agent_dashboard.py"], capture_output=True, timeout=10, check=True).stdout
    except Exception:
        cmd = v1 = None  # no settings/git history here: skip
    if cmd and b"hook_main" not in v1:
        with tempfile.TemporaryDirectory() as pd:
            os.makedirs(os.path.join(pd, "tools"))
            open(os.path.join(pd, "tools", "agent_dashboard.py"), "wb").write(v1)
            for env in ({"CLAUDE_PROJECT_DIR": pd}, {}):
                e = {k: v for k, v in os.environ.items() if k != "CLAUDE_PROJECT_DIR"}
                e.update(env)
                assert subprocess.run(["bash", "-c", cmd], input=b"{}", env=e, capture_output=True, timeout=10).returncode == 0, env
    # average cycle time: first merge per task, follow-up commits ignored, old merges excluded
    fs = {"S01-T01": now - 7200, "S01-T02": now - 3600, "S01-T03": now - 100}
    mg = [(now - 60, "S01-T01"), (now - 600, "S01-T01"), (now - 60, "S01-T02"), (now - 30 * 86400, "S01-T03"), (now - 10, "S09-T09")]
    assert sorted(cycle_times(fs, mg, now)) == [3540, 6600], cycle_times(fs, mg, now)
    # sprint parsing
    sp = parse_sprint_text("**Active sprint:** [x](sprint-9.md)", lambda fn: "# Sprint 9\n\n### S09-T01 — Do thing\n- Owner: backend\n- Depends on: S09-T00, S08-T02\n\n### S09-T02 — Other\n- Owner: frontend\n- Depends on: —\n")
    assert sp["file"] == "sprint-9.md" and [t["id"] for t in sp["tasks"]] == ["S09-T01", "S09-T02"]
    assert sp["tasks"][0]["owner"] == "backend" and sp["tasks"][0]["depends"] == ["S09-T00", "S08-T02"] and sp["tasks"][1]["depends"] == []
    with tempfile.TemporaryDirectory() as d:
        sub = os.path.join(d, "sess", "subagents")
        os.makedirs(sub)
        aid = "a" + "0123456789abcdef" * 1
        open(os.path.join(d, "sess.jsonl"), "w").write("\n".join(lines))
        open(os.path.join(sub, f"agent-{aid}.jsonl"), "w").write("\n".join(lines))
        json.dump({"agentType": "reviewer", "description": "Review TOOL-01 thing"}, open(os.path.join(sub, f"agent-{aid}.meta.json"), "w"))
        ctrl = os.path.join(d, "ctrl")
        for f in (os.path.join(d, "sess.jsonl"), os.path.join(sub, f"agent-{aid}.jsonl")):
            os.utime(f, (now, now))
        ag, n = collect(d, now + 4, ctrl)
        assert n == 1 and len(ag) == 2
        r = [a for a in ag if a["sub"]][0]
        assert r["role"] == "reviewer" and r["task"] == "TOOL-01" and r["id"] == aid and r["status"] == "running" and r["stoppable"]
        # stop flag: survives a quiet transcript (long tool call); removed on STOPPED or when >1h old
        stop_agent(ctrl, aid); os.utime(os.path.join(ctrl, "stop", aid), (now + 3, now + 3))  # fake clock
        assert [a for a in collect(d, now + 4, ctrl)[0] if a["sub"]][0]["stopping"]
        os.utime(os.path.join(sub, f"agent-{aid}.jsonl"), (now - 1000, now - 1000))
        r = [a for a in collect(d, now + 4, ctrl)[0] if a["sub"]][0]
        assert r["status"] == "finished" and os.path.exists(os.path.join(ctrl, "stop", aid))  # quiet but flag kept
        fl = os.path.join(ctrl, "stop", aid)
        os.utime(fl, (now - 4000, now - 4000))
        collect(d, now + 4, ctrl)
        assert not os.path.exists(fl)  # stale flag removed
        stop_agent(ctrl, aid); os.utime(fl, (now + 4, now + 4))
        stopped = lines + [json.dumps({"type": "assistant", "timestamp": iso(now + 5), "message": {"id": "z", "content": [{"type": "text", "text": "STATUS: STOPPED"}]}})]
        open(os.path.join(sub, f"agent-{aid}.jsonl"), "w").write("\n".join(stopped))
        os.utime(os.path.join(sub, f"agent-{aid}.jsonl"), (now + 4, now + 4))
        r = [a for a in collect(d, now + 5, ctrl)[0] if a["sub"]][0]
        assert not os.path.exists(fl) and r["status"] == "finished"  # STOPPED text clears flag, agent counts finished
        # SubagentHandback as last tool => finished although mtime is fresh
        hb = lines + [json.dumps({"type": "assistant", "timestamp": iso(now + 6), "message": {"id": "h", "content": [{"type": "tool_use", "name": "SubagentHandback", "input": {}}]}})]
        open(os.path.join(sub, f"agent-{aid}.jsonl"), "w").write("\n".join(hb))
        os.utime(os.path.join(sub, f"agent-{aid}.jsonl"), (now + 6, now + 6))
        assert [a for a in collect(d, now + 7, ctrl)[0] if a["sub"]][0]["status"] == "finished"
        open(os.path.join(sub, f"agent-{aid}.jsonl"), "w").write("\n".join(lines))
        os.utime(os.path.join(sub, f"agent-{aid}.jsonl"), (now + 6, now + 6))
        assert [a for a in collect(d, now + 7, ctrl)[0] if a["sub"]][0]["status"] == "running"
        os.remove(os.path.join(sub, f"agent-{aid}.jsonl")); collect(d, now, ctrl)
        assert not any(k.endswith(f"agent-{aid}.jsonl") for k in _cache)  # pruned
        # inbox
        rec = inbox_append(ctrl, "S04-T05", "hello")
        assert rec["status"] == "queued" and inbox_read(ctrl)[0]["task"] == "S04-T05"
        for badtask, note in (("bogus", ""), ("S04-T05", "x" * 501)):
            try: inbox_append(ctrl, badtask, note); raise SystemExit("should reject")
            except ValueError: pass
        # hook: cwd-based and transcript-based payloads
        stop_agent(ctrl, aid)
        sd = ctrl
        for p in ({"cwd": f"/x/.claude/worktrees/agent-{aid}"}, {"cwd": "/x", "transcript_path": f"/h/.claude/projects/p/s/subagents/agent-{aid}.jsonl"}, {"agent_id": aid}):
            code, msg = hook_run(p, sd)
            assert code == 2 and msg == STOP_MSG, p
        assert hook_run({"transcript_path": f"/h/subagents/agent-{aid}.jsonl.bak"}, sd)[0] == 0 and hook_run({"transcript_path": f"/h/xagent-{aid}.jsonl"}, sd)[0] == 0
        assert not AGENT_RE.fullmatch(aid + "\n") and not TASK_OK.fullmatch("S04-T05\n")
        assert hook_run({"cwd": "/x/.claude/worktrees/agent-a" + "f" * 16}, sd)[0] == 0 and hook_run({"cwd": "/x"}, sd)[0] == 0 and hook_run({}, sd)[0] == 0
        os.remove(os.path.join(sd, "stop", aid))
        assert hook_run({"cwd": f"/x/.claude/worktrees/agent-{aid}"}, sd)[0] == 0
        # HTTP security
        srv = make_server(0, d, d)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        port = srv.server_address[1]
        def req(method, path, body=None, headers=None):
            c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            c.request(method, path, body and json.dumps(body), dict({"Host": f"127.0.0.1:{port}"}, **(headers or {})))
            r = c.getresponse(); return r.status, r.read()
        assert req("POST", "/api/assign", {"task": "S04-T05", "note": ""})[0] == 403
        assert req("POST", "/api/stop", {"agentId": aid}, {"X-Dashboard-Token": "nope"})[0] == 403
        assert req("GET", "/", None, {"Host": "evil.example"})[0] == 403
        assert req("GET", "/api/state", None, {"Origin": "http://evil.example"})[0] == 403
        tk = {"X-Dashboard-Token": srv.token}
        assert req("POST", "/api/stop", {"agentId": "../x"}, tk)[0] == 400
        assert req("POST", "/api/stop", {"agentId": aid}, {"X-Dashboard-Token": "t\u00e9"})[0] == 403
        assert req("POST", "/api/stop", {"agentId": aid}, dict(tk, **{"Content-Length": "-5"}))[0] == 400
        assert req("POST", "/api/stop", {"agentId": aid}, tk)[0] == 200 and os.path.exists(os.path.join(d, ".claude", "agent-control", "stop", aid))
        st, b = req("POST", "/api/assign", {"task": "TOOL-2", "note": "n"}, tk)
        assert st == 200 and inbox_read(os.path.join(d, ".claude", "agent-control"))[0]["task"] == "TOOL-2"
        st, b = req("GET", "/api/state"); j = json.loads(b)
        assert st == 200 and {"kpis", "agents", "charts", "sprint", "requests"} <= set(j)
        st, b = req("GET", "/"); assert st == 200 and srv.token.encode() in b
        # backlog: add/edit/delete, read-only after status change, raw text stored, concurrent adds
        bd = os.path.join(d, "bl"); bp = backlog_path(bd)
        it = backlog_change(bd, "add", {"kind": "bug", "text": "<script>alert(1)</script>", "area": "web", "priority": "high"})
        assert len(open(bp).read().splitlines()) == 1 and json.loads(open(bp).readline())["text"] == "<script>alert(1)</script>" and it["status"] == "new"
        backlog_change(bd, "edit", {"id": it["id"], "kind": "feature", "text": "x", "area": "", "priority": ""})
        e = backlog_read(bd)[0]; assert e["kind"] == "feature" and "area" not in e and e["status"] == "new"
        for bad in ({"kind": "x", "text": "t"}, {"kind": "bug", "text": "  "}, {"kind": "bug", "text": "t", "area": "zz"}):
            try: backlog_change(bd, "add", bad); raise SystemExit("should reject")
            except ValueError: pass
        ts = [threading.Thread(target=backlog_change, args=(bd, "add", {"kind": "change", "text": str(i)})) for i in range(20)]
        [t.start() for t in ts]; [t.join() for t in ts]
        assert len(backlog_read(bd)) == 21 and not [f for f in os.listdir(os.path.dirname(bp)) if f.endswith(".tmp")]
        lines = _bl_lines(bp); rec = json.loads(lines[0]); rec["status"] = "planned"; lines[0] = json.dumps(rec); _bl_save(bp, lines)
        for op in ("edit", "delete"):
            try: backlog_change(bd, op, {"id": it["id"], "kind": "bug", "text": "t"}); raise SystemExit("should reject")
            except ValueError: pass
        backlog_change(bd, "delete", {"id": backlog_read(bd)[1]["id"]}); assert len(backlog_read(bd)) == 20
        assert req("POST", "/api/backlog", {"op": "add", "kind": "bug", "text": "t"})[0] == 403
        assert req("POST", "/api/backlog", {"op": "add", "kind": "bug", "text": "http t"}, tk)[0] == 200 and req("POST", "/api/backlog", {"op": "zap"}, tk)[0] == 400
        srv.shutdown()
    print("self-test OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--projects-dir", default=default_projects_dir())
    ap.add_argument("--self-test", "--self-check", action="store_true")
    ap.add_argument("--hook", action="store_true", help="PreToolUse hook mode (reads JSON on stdin)")
    a = ap.parse_args()
    if a.self_test:
        return self_test()
    srv = make_server(a.port, a.projects_dir, repo_root())
    print(f"Serving http://127.0.0.1:{a.port} (projects: {a.projects_dir})")
    srv.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
