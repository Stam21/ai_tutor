import { el } from '@ai-tutor/i18n';

export default function Loading() {
  return (
    <div role="status" aria-label={el.adaptive.loading}>
      <div className="skeleton-card" aria-hidden="true" />
      <div className="skeleton-card" aria-hidden="true" />
    </div>
  );
}
