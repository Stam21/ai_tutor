'use client';
import { createElement, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { Value } from './answer-inputs';

type Mode = 'loading' | 'mathlive' | 'fallback';
type MF = HTMLElement & {
  value: string;
  readOnly: boolean;
  errors: readonly unknown[];
  getValue: (f: string) => string;
  setValue: (v: string) => void;
};
type MK = EventTarget & {
  show: () => void;
  hide: () => void;
  visible: boolean;
  boundingRect: DOMRect;
};

const load = () =>
  Promise.race([
    import('mathlive'),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 8000)),
  ]);

/** Math answer: MathLive field (virtual keyboard on touch, toggle on desktop); plain LaTeX input if MathLive fails to load. Value = [latex, '1' when MathLive reports syntax errors]. */
export function MathInput({
  part,
  value,
  busy,
  error,
  describedBy,
  onChange,
  onSubmit,
}: {
  part: string;
  value: Value;
  busy: boolean;
  error?: string;
  describedBy: string;
  onChange: (v: Value) => void;
  onSubmit: () => void;
}) {
  const [mode, setMode] = useState<Mode>('loading');
  const [attempt, setAttempt] = useState(0);
  const ref = useRef<MF | null>(null);
  const mk = useRef<MK | null>(null);
  const cb = useRef({ onChange, onSubmit });
  cb.current = { onChange, onSubmit };
  const initial = useRef(value[0] ?? '');

  useEffect(() => {
    let dead = false;
    setMode('loading');
    load().then(
      (m) => {
        if (dead) return;
        m.MathfieldElement.fontsDirectory = '/mathlive-fonts'; // self-hosted, no CDN (GDPR)
        m.MathfieldElement.soundsDirectory = null;
        mk.current = (window as unknown as { mathVirtualKeyboard: MK }).mathVirtualKeyboard;
        setMode('mathlive');
      },
      () => !dead && setMode('fallback'),
    );
    return () => {
      dead = true;
    };
  }, [attempt]);

  // Keyboard geometry: --mk-h lets the sticky check bar and page padding clear the keyboard.
  useEffect(() => {
    const k = mk.current;
    if (mode !== 'mathlive' || !k) return;
    const onGeo = () => {
      const h = k.visible ? Math.round(k.boundingRect.height) : 0;
      document.documentElement.style.setProperty('--mk-h', `${h}px`);
      document.documentElement.style.setProperty('--mk-pad', `${h ? h + 96 : 0}px`); // + sticky check bar, so scrollIntoView clears both
      if (k.visible) {
        ref.current?.scrollIntoView({ block: 'nearest' });
        document.getElementById(`fb-${part}`)?.scrollIntoView({ block: 'nearest' });
      }
    };
    k.addEventListener('geometrychange', onGeo);
    return () => {
      k.removeEventListener('geometrychange', onGeo);
      k.hide();
      document.documentElement.style.removeProperty('--mk-h');
      document.documentElement.style.removeProperty('--mk-pad');
    };
  }, [mode, part]);

  useEffect(() => {
    const f = ref.current;
    if (mode !== 'mathlive' || !f) return;
    f.setValue(initial.current);
    f.setAttribute('math-virtual-keyboard-policy', 'manual');
    const input = () =>
      cb.current.onChange([f.getValue('latex').trim(), ...(f.errors.length ? ['1'] : [])]);
    const focus = () => matchMedia('(pointer: coarse)').matches && mk.current?.show();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') mk.current?.hide();
      if (e.key === 'Enter') {
        e.preventDefault();
        cb.current.onSubmit();
      }
    };
    f.addEventListener('input', input);
    f.addEventListener('focusin', focus);
    f.addEventListener('keydown', key);
    return () => {
      f.removeEventListener('input', input);
      f.removeEventListener('focusin', focus);
      f.removeEventListener('keydown', key);
    };
  }, [mode]);

  useEffect(() => {
    if (ref.current) ref.current.readOnly = busy;
    if (busy) mk.current?.hide();
  }, [busy, mode]);

  const id = `math-${part}`;
  const eid = `math-error-${part}`;
  const dby = `math-help-${part} ${describedBy}${error ? ` ${eid}` : ''}`;
  return (
    <>
      <label htmlFor={id} id={`${id}-label`}>
        {mode === 'fallback' ? el.math.fallbackLabel : el.math.label}
      </label>
      {mode === 'loading' && <div className="math-skeleton" aria-busy="true" />}
      {mode === 'mathlive' &&
        createElement('math-field', {
          ref,
          id,
          'data-testid': `math-input-${part}`,
          'data-mode': 'mathlive',
          'aria-labelledby': `${id}-label`,
          'aria-describedby': dby,
          'aria-invalid': error ? 'true' : undefined,
          placeholder: el.math.placeholder,
          class: 'math-field',
        })}
      {mode === 'fallback' && (
        <>
          <input
            id={id}
            data-testid={`math-input-${part}`}
            data-mode="fallback"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            lang="en"
            value={value[0] ?? ''}
            readOnly={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={dby}
            onChange={(e) => onChange([e.target.value])}
          />
          <p
            role="status"
            className="hint math-notice"
            data-testid={`math-fallback-notice-${part}`}
          >
            {el.math.fallbackNotice}
          </p>
          <button type="button" className="btn secondary" onClick={() => setAttempt((n) => n + 1)}>
            {el.math.retry}
          </button>
        </>
      )}
      <div className="math-tools">
        {mode === 'mathlive' && (
          <button
            type="button"
            className="btn secondary"
            data-testid={`math-keyboard-toggle-${part}`}
            disabled={busy}
            onClick={() =>
              mk.current?.visible ? mk.current.hide() : (ref.current?.focus(), mk.current?.show())
            }
          >
            {el.math.keyboardToggle}
          </button>
        )}
        <p id={`math-help-${part}`} className="hint">
          {el.math.help}
        </p>
      </div>
      {error && (
        <p id={eid} data-testid={eid} role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
