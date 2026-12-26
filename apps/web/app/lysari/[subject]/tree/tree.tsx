'use client';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { ChevronIcon } from '../../../icons';
import { Problems } from '../../problems';

type Item = {
  id: number;
  title: string;
  source: string | null;
  difficulty: number;
  tags: string[];
};

// shortcut: first 50 exercises of a section, no paging; add paging when a section outgrows that.
export function SectionDetails({
  id,
  title,
  from,
  defaultOpen,
}: {
  id: number;
  title: string;
  from: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    setItems(null);
    fetch(`/api/exercises?section=${id}&limit=50`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { items: Item[] }) => live && setItems(d.items))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, id, attempt]);

  return (
    <details open={defaultOpen || undefined} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{title}</span>
        <ChevronIcon />
      </summary>
      {open && (
        <div className="sec-body">
          {failed ? (
            <>
              <p role="alert" className="err">
                {el.tree.sectionError}
              </p>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {el.lysari.retry}
              </button>
            </>
          ) : items === null ? (
            <ul className="list" aria-busy="true" aria-label={title}>
              {[0, 1].map((i) => (
                <li key={i} className="skeleton-row" aria-hidden="true" />
              ))}
            </ul>
          ) : items.length === 0 ? (
            <p className="notice">{el.tree.sectionEmpty}</p>
          ) : (
            <Problems items={items} from={from} label={title} />
          )}
        </div>
      )}
    </details>
  );
}
