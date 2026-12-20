'use client';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { Rich } from '../../../exercise-renderer';

type Sel = { side: 'l' | 'r'; i: number } | null;

/** Stable shuffle of 0..n-1 seeded by the part ref, so the authored order of `right` (possibly the key order) is not shown. */
function shuffled(n: number, seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const a = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const j = h % (k + 1);
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}

type Props = {
  part: string;
  left: string[];
  right: string[];
  value: string[];
  busy: boolean;
  describedBy: string;
  onChange: (v: string[]) => void;
};

export function MatchingInput({ part, left, right, value, busy, describedBy, onChange }: Props) {
  const L = el.match.letters;
  const pairs = value.map((s) => s.split(':').map(Number) as [number, number]);
  const rOf = (i: number) => pairs.find((p) => p[0] === i)?.[1];
  const lOf = (j: number) => pairs.find((p) => p[1] === j)?.[0];
  const [order, setOrder] = useState(() => right.map((_, k) => k));
  useEffect(() => setOrder(shuffled(right.length, part)), [right.length, part]); // after mount: no hydration mismatch
  const [sel, setSel] = useState<Sel>(null);
  const [live, setLive] = useState('');
  const [drag, setDrag] = useState<{ j: number; x: number; y: number; over: number | null } | null>(
    null,
  );
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const focusLeft = (i: number) =>
    setTimeout(
      () =>
        root.current
          ?.querySelector<HTMLElement>(`[data-testid="match-left-${part}-${i}"]`)
          ?.focus(),
      0,
    );

  const commit = (next: [number, number][]) => onChange(next.map(([a, b]) => `${a}:${b}`));
  const setPair = (i: number, j: number) => {
    const old = lOf(j);
    commit([...pairs.filter((p) => p[0] !== i && p[1] !== j), [i, j]]);
    setSel(null);
    setLive(
      el.match.paired(i + 1, L[j]) +
        (old !== undefined && old !== i ? `. ${el.match.unpaired(old + 1)}` : ''),
    );
    focusLeft(i);
  };
  const unpair = (i: number) => {
    commit(pairs.filter((p) => p[0] !== i));
    setSel(null);
    setLive(el.match.unpaired(i + 1));
  };
  const pick = (side: 'l' | 'r', i: number) => {
    if (busy) return;
    if (sel && sel.side === side) {
      if (sel.i === i) {
        setSel(null);
        return;
      }
    } else if (sel) {
      const [li, rj] = side === 'l' ? [i, sel.i] : [sel.i, i];
      if (side === 'r' && rOf(li) === rj) unpair(li);
      else setPair(li, rj);
      return;
    }
    setSel({ side, i });
    setLive(el.match.selected(side === 'l' ? String(i + 1) : L[i]));
  };

  const onDown = (e: React.PointerEvent, j: number) => {
    if (busy || e.button) return;
    const sx = e.clientX,
      sy = e.clientY;
    const t = e.currentTarget as HTMLElement;
    t.setPointerCapture(e.pointerId);
    moved.current = false;
    const overAt = (x: number, y: number) => {
      const n = document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-left="${part}"]`);
      return n ? Number(n.dataset.i) : null;
    };
    const move = (m: PointerEvent) => {
      if (!moved.current && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
      moved.current = true;
      setDrag({ j, x: m.clientX, y: m.clientY, over: overAt(m.clientX, m.clientY) });
    };
    const end = (u: PointerEvent) => {
      t.removeEventListener('pointermove', move);
      t.removeEventListener('pointerup', end);
      t.removeEventListener('pointercancel', end);
      setDrag(null);
      const over = u.type === 'pointerup' && moved.current ? overAt(u.clientX, u.clientY) : null;
      if (over !== null) setPair(over, j);
      setTimeout(() => (moved.current = false), 0); // swallow the click that follows a drag
    };
    t.addEventListener('pointermove', move);
    t.addEventListener('pointerup', end);
    t.addEventListener('pointercancel', end);
  };

  return (
    <div
      ref={root}
      data-testid={`match-${part}`}
      aria-describedby={describedBy}
      onKeyDown={(e) => e.key === 'Escape' && sel && setSel(null)}
    >
      <p className="hint">{el.match.hint}</p>
      <div className="match-cols">
        <div className="match-col">
          <h3>{el.match.leftHead}</h3>
          {left.map((t, i) => {
            const j = rOf(i);
            return (
              <div key={i} className="match-item">
                <button
                  type="button"
                  className={`match-btn${drag?.over === i ? ' drop' : ''}`}
                  data-left={part}
                  data-i={i}
                  data-testid={`match-left-${part}-${i}`}
                  aria-pressed={sel?.side === 'l' && sel.i === i}
                  aria-describedby={j !== undefined ? `match-pair-${part}-${i}` : undefined}
                  disabled={busy}
                  aria-disabled={busy}
                  onClick={() => pick('l', i)}
                  onKeyDown={(e) =>
                    (e.key === 'Delete' || e.key === 'Backspace') &&
                    j !== undefined &&
                    (e.preventDefault(), unpair(i))
                  }
                >
                  <span className="match-badge">{i + 1}</span>
                  <span>
                    <Rich src={t} />
                  </span>
                  {j !== undefined && (
                    <span
                      id={`match-pair-${part}-${i}`}
                      data-testid={`match-pair-${part}-${i}`}
                      className="match-with"
                    >
                      {el.match.pairedWith(L[j])}
                    </span>
                  )}
                </button>
                {j !== undefined && (
                  <button
                    type="button"
                    className="btn secondary match-unpair"
                    data-testid={`match-unpair-${part}-${i}`}
                    aria-label={el.match.unpairItem(i + 1)}
                    disabled={busy}
                    onClick={() => unpair(i)}
                  >
                    {el.match.unpair}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="match-col">
          <h3>{el.match.rightHead}</h3>
          {order.map((j) => {
            const o = lOf(j);
            return (
              <button
                key={j}
                type="button"
                className={`match-btn${drag?.j === j ? ' origin' : ''}`}
                data-testid={`match-right-${part}-${j}`}
                aria-pressed={sel?.side === 'r' && sel.i === j}
                disabled={busy}
                aria-disabled={busy}
                onClick={() => !moved.current && pick('r', j)}
              >
                <span
                  className="match-handle"
                  aria-hidden="true"
                  title={el.match.dragHandle}
                  data-testid={`match-handle-${part}-${j}`}
                  onPointerDown={(e) => onDown(e, j)}
                >
                  ⠿
                </span>
                <span className="match-badge">{L[j]}</span>
                <span>
                  <Rich src={right[j]} />
                </span>
                <span className="sr-only">
                  {o !== undefined ? el.match.pairedWith(String(o + 1)) : el.match.free}
                </span>
                {o !== undefined && (
                  <span className="match-badge" aria-hidden="true">
                    {o + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" role="status" aria-atomic="true" data-testid={`match-live-${part}`}>
        {live}
      </p>
      {drag && (
        <div className="match-clone" style={{ left: drag.x + 8, top: drag.y + 8 }}>
          <Rich src={right[drag.j]} />
        </div>
      )}
    </div>
  );
}
