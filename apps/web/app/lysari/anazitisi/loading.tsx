import { el } from '@ai-tutor/i18n';

export default function Loading() {
  return (
    <div role="status" aria-label={el.search.loading}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton-row" aria-hidden="true" />
      ))}
    </div>
  );
}
