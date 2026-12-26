// Stand-in for apps/math-grader: two formulas are equal when their values agree at a few points.
// shortcut: numeric comparison of school-level LaTeX only; the real app asks sympy.
const FN: Record<string, (x: number) => number> = {
  '\\ln': Math.log,
  '\\sin': Math.sin,
  '\\cos': Math.cos,
  '\\tan': Math.tan,
};

function evaluate(latex: string, at: (name: string) => number): number {
  const t =
    latex
      .replace(/\\(left|right|,|;|!|:)|\\ /g, ' ')
      .replaceAll('{,}', '.')
      .replace(/\\exponentialE(?![A-Za-z])|\\mathrm\{e\}/g, 'e')
      .match(/\\[A-Za-z]+|[^\s]/g) ?? [];
  let i = 0;
  const eat = (x: string) => {
    if (t[i++] !== x) throw new Error(`expected ${x}`);
  };
  const group = (close: string) => {
    i++;
    const v = sum();
    eat(close);
    return v;
  };
  /** Argument of \frac, \sqrt or ^: a group, or a single character. */
  const arg = () => {
    if (t[i] === '{') return group('}');
    if (/^\d$/.test(t[i] ?? '')) return Number(t[i++]);
    return atom();
  };
  function atom(): number {
    const x = t[i];
    if (x === undefined) throw new Error('unexpected end');
    if (x === '(') return group(')');
    if (x === '{') return group('}');
    if (/^[\d.]$/.test(x)) {
      let n = '';
      while (/^[\d.]$/.test(t[i] ?? '')) n += t[i++];
      return Number(n);
    }
    i++;
    if (x === '\\frac' || x === '\\dfrac') {
      const n = arg();
      return n / arg();
    }
    if (x === '\\sqrt') return Math.sqrt(arg());
    if (x === '\\pi') return Math.PI;
    if (x === 'e') return Math.E;
    if (x in FN) {
      let p = 1;
      if (t[i] === '^') {
        i++;
        p = arg();
      }
      let v = power();
      while (/^[A-Za-z]$/.test(t[i] ?? '')) v *= power(); // \ln 2x
      return FN[x](v) ** p;
    }
    if (/^[A-Za-z]$/.test(x)) return at(x);
    throw new Error(`unknown ${x}`);
  }
  function power(): number {
    const base = atom();
    if (t[i] !== '^') return base;
    i++;
    return base ** arg();
  }
  function product(): number {
    let sign = 1;
    while (t[i] === '-' || t[i] === '+') if (t[i++] === '-') sign = -sign;
    let v = power();
    for (;;) {
      if (t[i] === '\\cdot' || t[i] === '\\times' || t[i] === '*') {
        i++;
        v *= power();
      } else if (t[i] === '/') {
        i++;
        v /= power();
      } else if (t[i] === undefined || /^[-+)}]$/.test(t[i])) return sign * v;
      else v *= power();
    }
  }
  function sum(): number {
    let v = product();
    while (t[i] === '+' || t[i] === '-') v += product();
    return v;
  }
  const v = sum();
  if (i < t.length) throw new Error(`unexpected ${t[i]}`);
  return v;
}

export function sameFormula(a: string, b: string): boolean {
  let compared = 0;
  try {
    for (const p of [0.37, 1.61, 2.83]) {
      const at = (n: string) => p + (n.charCodeAt(0) % 7) / 10;
      const [x, y] = [evaluate(a, at), evaluate(b, at)];
      if (Number.isNaN(x) && Number.isNaN(y)) continue;
      if (!(Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y)))) return false;
      compared++;
    }
  } catch {
    return false; // not readable: wrong, as in the grader
  }
  return compared > 0;
}
