"""FastAPI wrapper: each check runs in a forked worker with CPU/memory limits and a wall-clock timeout."""
import hashlib
import hmac
import multiprocessing as mp
import os
import resource
import threading

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from grader import equivalent

WALL_SECONDS = 2.0  # shortcut: fixed limits, make configurable when per-question limits are needed
CPU_SECONDS = 2
MEM_BYTES = 1 << 30

# fork keeps sympy already imported in the parent, so a check costs ms rather than a cold import
_ctx = mp.get_context("fork")
_slots = threading.BoundedSemaphore(4)  # caps concurrent workers (each up to MEM_BYTES)
_cache: dict[str, bool] = {}  # shortcut: unbounded in-process dict, use LRU/Redis when memory or multiple replicas matter


def _worker(conn, expected: str, given: str) -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
    resource.setrlimit(resource.RLIMIT_AS, (MEM_BYTES, MEM_BYTES))
    try:
        conn.send(equivalent(given, expected))
    except BaseException:  # MemoryError etc: report as failure of the check, not as a wrong answer
        conn.send(None)


def check(expected: str, given: str, wall: float = WALL_SECONDS) -> bool | None:
    """True/False, or None on timeout/worker failure. Never returns False for a timeout."""
    key = hashlib.sha256(f"{expected}\x00{given}".encode()).hexdigest()
    if key in _cache:
        return _cache[key]
    with _slots:
        recv, send = _ctx.Pipe(duplex=False)
        p = _ctx.Process(target=_worker, args=(send, expected, given), daemon=True)
        p.start()
        send.close()
        result = None
        if recv.poll(wall):
            try:
                result = recv.recv()
            except EOFError:
                result = None
        if p.is_alive():
            p.kill()
        p.join()
        recv.close()
    if result is not None:
        _cache[key] = result
    return result


class Req(BaseModel):
    expected: str = Field(max_length=2000)
    given: str = Field(max_length=2000)
    variables: list[str] = []  # shortcut: accepted but unused, the parser infers symbols; use to restrict symbols later


app = FastAPI()


@app.post("/equivalent")
def post_equivalent(req: Req, x_grader_token: str | None = Header(default=None)):
    token = os.environ.get("MATH_GRADER_TOKEN")  # read per request; unset = open (local dev)
    if token and not hmac.compare_digest((x_grader_token or "").encode(), token.encode()):
        raise HTTPException(status_code=401)
    r = check(req.expected, req.given)
    return {"status": "timeout"} if r is None else {"equivalent": r}
