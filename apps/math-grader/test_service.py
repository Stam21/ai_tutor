import time

import service
from fastapi.testclient import TestClient

client = TestClient(service.app)


def test_timeout_then_service_still_answers(monkeypatch):
    monkeypatch.setattr(service, "equivalent", lambda a, e: [time.sleep(0.01) for _ in iter(int, 1)])
    t = time.time()
    r = client.post("/equivalent", json={"expected": "hang", "given": "hang", "variables": []})
    assert time.time() - t < service.WALL_SECONDS + 1
    assert r.json() == {"status": "timeout"}
    monkeypatch.undo()
    r = client.post("/equivalent", json={"expected": "2x+2", "given": "2(x+1)", "variables": ["x"]})
    assert r.json() == {"equivalent": True}


def test_cpu_bound_hang_is_killed(monkeypatch):
    monkeypatch.setattr(service, "equivalent", lambda a, e: [None for _ in iter(int, 1)])
    assert service.check("cpu", "cpu", wall=0.5) is None


def test_repeat_served_from_cache(monkeypatch):
    body = {"expected": "x+1", "given": "1+x", "variables": ["x"]}
    assert client.post("/equivalent", json=body).json() == {"equivalent": True}
    monkeypatch.setattr(service, "_ctx", None)  # any new worker would crash
    assert client.post("/equivalent", json=body).json() == {"equivalent": True}


def test_token_required_when_configured(monkeypatch):
    body = {"expected": "t+1", "given": "1+t", "variables": []}
    assert client.post("/equivalent", json=body).status_code == 200  # unset: open
    monkeypatch.setenv("MATH_GRADER_TOKEN", "s3cret")
    assert client.post("/equivalent", json=body).status_code == 401
    assert client.post("/equivalent", json=body, headers={"X-Grader-Token": "bad"}).status_code == 401
    assert client.post("/equivalent", json=body, headers={"X-Grader-Token": "s3cret"}).json() == {"equivalent": True}


def test_wrong_answer_is_false_not_timeout():
    r = client.post("/equivalent", json={"expected": "2x+2", "given": "2x+1", "variables": []})
    assert r.json() == {"equivalent": False}


def test_real_expensive_pair_times_out_then_next_request_answers():
    body = {"expected": r"(a+b+c+d+e)^{30}", "given": r"(a+b+c+d+f)^{30}", "variables": []}
    t = time.time()
    r = client.post("/equivalent", json=body)
    assert time.time() - t < service.WALL_SECONDS + 1
    assert r.json() == {"status": "timeout"}
    r = client.post("/equivalent", json={"expected": "x+1", "given": "1+x", "variables": ["x"]})
    assert r.json() == {"equivalent": True}
