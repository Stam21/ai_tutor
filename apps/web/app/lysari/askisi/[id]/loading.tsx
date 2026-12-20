import { el } from '@ai-tutor/i18n';

export default function Loading() {
  return (
    <div
      role="status"
      aria-label={el.player.loading}
      className="grid"
      style={{ gridTemplateColumns: '1fr' }}
    >
      <div className="skeleton-row" style={{ minHeight: 40 }} aria-hidden="true" />
      <div className="skeleton-row" style={{ minHeight: 160 }} aria-hidden="true" />
      <div className="skeleton-row" style={{ minHeight: 120 }} aria-hidden="true" />
    </div>
  );
}
