import { el } from '@ai-tutor/i18n';

// shortcut: one loading/error/not-found boundary for all /lysari routes, split per route if they need different copy.
export default function Loading() {
  return (
    <div role="status" aria-label={el.lysari.loading}>
      <div className="grid">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton-card" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}
