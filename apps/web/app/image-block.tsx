'use client';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';

// shortcut: no caption field in the schema, add <figcaption> when it gets `caption`.
export function ImageBlock({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>('loading');
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // the load/error event may fire before hydration
    const i = ref.current;
    if (i?.complete) setState(i.naturalWidth > 0 ? 'ok' : 'fail');
  }, []);
  if (state === 'fail')
    return (
      <div className="media-fail" role="img" aria-label={alt}>
        {el.render.imageFailed}
        <small>{alt}</small>
      </div>
    );
  return (
    <figure className="media">
      <div
        className={`media-box${state === 'loading' ? ' loading' : ''}`}
        aria-busy={state === 'loading'}
      >
        <img
          ref={ref}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setState('ok')}
          onError={() => setState('fail')}
        />
      </div>
    </figure>
  );
}
