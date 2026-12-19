"""Pure grading functions. Parsing goes through SymPy's ANTLR LaTeX parser only; no string evaluation."""
import sympy
from sympy.parsing.latex import parse_latex


def parse(latex: str) -> sympy.Expr:
    return parse_latex(latex.strip())


def equivalent(answer: str, expected: str) -> bool:
    """Symbolic equivalence: difference simplifies to zero."""
    try:
        return sympy.simplify(parse(answer) - parse(expected)) == 0
    except Exception:  # unparsable input is simply wrong, never an error for the student
        return False


def within_tolerance(answer: str, expected: str, tol: float, relative: bool = False) -> bool:
    """Numeric check; tol is absolute, or a fraction of |expected| when relative."""
    try:
        a, e = float(parse(answer).evalf()), float(parse(expected).evalf())
    except Exception:
        return False
    return abs(a - e) <= (tol * abs(e) if relative else tol)


def grade(answer: str, expected: str, tol: float = 0.0, relative: bool = False,
          unit: str | None = None, expected_unit: str | None = None) -> bool:
    # shortcut: units are compared as normalized strings (no conversion, e.g. m vs cm), upgrade to sympy.physics.units when needed
    if (unit or "").strip() != (expected_unit or "").strip():
        return False
    return equivalent(answer, expected) or within_tolerance(answer, expected, tol, relative)
