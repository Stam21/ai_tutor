'use client';

import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';

const KEY = 'cookie-notice-ack';

// Only essential cookies are used, so this is an information notice, not a consent gate.
export function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(!localStorage.getItem(KEY)), []);
  const ref = useRef<HTMLDivElement>(null);
  // Publish the banner height so the sticky CMS save bar sits above it.
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--cookie-h',
      `${show ? (ref.current?.offsetHeight ?? 0) : 0}px`,
    );
  }, [show]);
  if (!show) return null;
  return (
    <div ref={ref} className="cookie" role="region" aria-label={el.legal.cookieText}>
      <span>{el.legal.cookieText}</span>
      <button
        className="btn"
        onClick={() => {
          localStorage.setItem(KEY, '1');
          setShow(false);
        }}
      >
        {el.legal.cookieOk}
      </button>
    </div>
  );
}
