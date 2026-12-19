"""50 typical uncached checks through the worker path; fails if p95 >= 800 ms. Run: python benchmark.py"""
import statistics
import sys
import time

import service

exprs = ["2x+2", "x^2-1", "\\frac{x}{2}", "3x-5", "x^2+2x+1", "\\sqrt{4}", "5", "\\frac{1}{3}", "2(x+1)^2", "x^3-x"]
cases = [(e, f"{e}+{i}" if i % 2 else f"({e})+0*{i}") for i, e in enumerate(exprs * 5)]
assert len(set(cases)) == 50
times = []
for e, g in cases:
    t = time.perf_counter()
    assert service.check(e, g) is not None
    times.append((time.perf_counter() - t) * 1000)
p95 = statistics.quantiles(times, n=20)[18]
print(f"n={len(times)} p50={statistics.median(times):.0f}ms p95={p95:.0f}ms max={max(times):.0f}ms")
sys.exit(0 if p95 < 800 else 1)
