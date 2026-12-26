import re
from pathlib import Path

from grader import equivalent, grade, within_tolerance


def test_factored_equivalent_to_expanded():
    assert equivalent("2(x+1)", "2x+2")


def test_constants_and_mathlive_forms():
    for a, b in [
        (r"\ln e", "1"),
        (r"\sin\frac{\pi}{2}", "1"),
        (r"\sqrt3-\frac83", r"\sqrt{3}-\frac{8}{3}"),
        (r"\frac{9\sqrt5}{10}", r"\frac{9}{\sqrt{20}}"),
        (r"x\exponentialE^{x}", "xe^x"),
        (r"2\ln2", r"\ln4"),
    ]:
        assert equivalent(a, b), (a, b)
    assert not equivalent("e", "2.718")


def test_different_expression_not_equivalent():
    assert not equivalent("2x+1", "2x+2")


def test_unparsable_is_wrong():
    assert not equivalent("\\frac{", "2x+2")


def test_numeric_inside_tolerance_passes():
    assert within_tolerance("3.14", "3.14159", 0.01)
    assert within_tolerance("1.04", "1", 0.05, relative=True)


def test_numeric_outside_tolerance_fails():
    assert not within_tolerance("3.2", "3.14159", 0.01)
    assert not within_tolerance("1.2", "1", 0.05, relative=True)


def test_grade_tolerance_is_a_parameter():
    assert not grade("3.14", "3.14159", tol=0.0001)
    assert grade("3.14", "3.14159", tol=0.01)


def test_units_must_match():
    assert grade("5", "5", unit="m", expected_unit="m")
    assert not grade("5", "5", unit="cm", expected_unit="m")
    assert not grade("5", "5", expected_unit="m")


def test_no_unsafe_calls_in_app():
    banned = re.compile(r"\b(" + "|".join(["sym" + "pify", "parse" + "_expr", "ev" + "al", "ex" + "ec"]) + r")\s*\(")
    root = Path(__file__).parent
    hits = [str(p) for p in root.rglob("*.py") if ".venv" not in p.parts and banned.search(p.read_text())]
    assert hits == []
