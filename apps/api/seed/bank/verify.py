"""Sympy re-derivation of every bank answer key. stdin: JSON list of {slug, defs, answers:{ref:{spec, check}}}. stdout: JSON list of results.
Check strings are repo-authored sympy expressions (sympify, not user input). Needs apps/math-grader/requirements.txt."""
import json, os, sys
import sympy as sp
from sympy import S, Symbol

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../math-grader"))
import grader  # noqa: E402  (the same LaTeX parser students' answers go through)

NS = {k: v for k, v in sp.__dict__.items() if not k.startswith("_")}
for n in "xytabcdkmnpuh":
    NS[n] = Symbol(n, real=True)
NS["L"] = lambda f, a, d="+-": sp.limit(sp.sympify(f, locals=NS) if isinstance(f, str) else f, NS["x"], a, d)
NS["ints"] = lambda D, lo, hi: [i for i in range(lo, hi + 1) if D.contains(i) == S.true]  # integers of D in [lo, hi]
NS["frange"] = lambda f, I: sp.calculus.util.function_range(f, NS["x"], I)
NS["countif"] = lambda items, pred: sum(1 for i in items if truth(pred(i)))  # how many items satisfy a Lambda predicate
NS["dom"] = lambda f: sp.calculus.util.continuous_domain(f, NS["x"], S.Reals)


def ev(s, ns):
    return sp.sympify(s, locals=ns)


def truth(v):
    if v in (S.true, True): return True
    if v in (S.false, False): return False
    raise ValueError(f"not a boolean: {v}")


def run(item):
    ns = dict(NS)
    for k, v in (item.get("defs") or {}).items():
        ns[k] = ev(v, ns)
    out = []
    for ref, a in item["answers"].items():
        spec, chk = a["spec"], a["check"]
        r = {"slug": item["slug"], "ref": ref, "status": "ok", "msg": ""}
        try:
            if "unchecked" in chk:
                r["status"], r["msg"] = "unchecked", chk["unchecked"]
            else:
                for c in chk.get("support", []):
                    if not truth(ev(c, ns)): raise AssertionError(f"support claim false: {c}")
                if "py" in chk:
                    k = spec["kind"]
                    if k == "numeric":
                        got = float(sp.N(ev(chk["py"], ns)))
                        if abs(got - spec["value"]) > max(spec["tolerance"], 1e-9): raise AssertionError(f"numeric: sympy {got} != key {spec['value']}")
                    elif k == "expression":
                        want = ev(chk["py"], ns)
                        parsed = grader.parse(spec["expected"])
                        parsed = parsed.subs({s: ns[s.name] for s in parsed.free_symbols if s.name in ns})
                        if sp.simplify(parsed - want) != 0: raise AssertionError(f"expression: key {spec['expected']} != sympy {want}")
                    elif k == "true_false":
                        if truth(ev(chk["py"], ns)) != spec["correct"]: raise AssertionError("true_false key disagrees with sympy")
                    elif k in ("mcq", "multi_select"):
                        flags = [truth(ev(c, ns)) for c in chk["py"]]
                        if len(flags) != len(spec["options"]): raise AssertionError("need one boolean per option")
                        want = [spec["correct"]] if k == "mcq" else spec["correct"]
                        if [i for i, f in enumerate(flags) if f] != sorted(want): raise AssertionError(f"options true for {flags}, key {want}")
                    else:
                        raise AssertionError(f"py check not supported for {k}")
        except Exception as e:  # any failure is a gate error with the reason
            r["status"], r["msg"] = "fail", f"{type(e).__name__}: {e}"
        out.append(r)
    return out


if __name__ == "__main__":
    print(json.dumps([r for it in json.load(sys.stdin) for r in run(it)], ensure_ascii=False))
