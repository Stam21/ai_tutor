import { el } from '@ai-tutor/i18n';

export default function Loading() {
  return (
    <div role="status" aria-label={el.lysari.loading} className="tree-wrap">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton-row" aria-hidden="true" />
      ))}
    </div>
  );
}
