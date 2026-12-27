import { el } from '@ai-tutor/i18n';

const T = el.market;

/** Loading, or a failure with a way to try again. */
export function Status({ error, retry }: { error?: boolean; retry?: () => void }) {
  if (!error)
    return (
      <div role="status" aria-busy="true" className="mk-stack">
        <span className="sr">{T.loading}</span>
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
    );
  return (
    <div className="mk-stack">
      <p role="alert" className="error">
        {T.loadError}
      </p>
      <button type="button" className="btn secondary" onClick={retry}>
        {T.retry}
      </button>
    </div>
  );
}
