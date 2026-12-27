import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import type { ProductCard } from '@/lib/market';
import type { Subject } from '@/lib/lysari';
import { Letter, subjectHead } from '../letters';

const T = el.market;

/** Five stars, filled up to the rating; the number is there for everyone. */
export const Stars = ({ rating, reviews }: { rating: number | null; reviews?: number }) =>
  rating === null ? (
    <span className="hint">{T.noRating}</span>
  ) : (
    <span className="mk-stars">
      <span
        aria-hidden="true"
        style={{ '--part': `${(rating / 5) * 100}%` } as React.CSSProperties}
      >
        ★★★★★
      </span>
      <span className={reviews === undefined ? 'sr' : 'hint'}>
        {reviews === undefined ? T.review.star(rating) : T.rating(rating, reviews)}
      </span>
    </span>
  );

export const size = (p: Pick<ProductCard, 'exercises' | 'weeks'>) =>
  [p.weeks > 0 && T.weeks(p.weeks), T.exercises(p.exercises)].filter(Boolean).join(', ');

export function Products({ items, subjects }: { items: ProductCard[]; subjects: Subject[] }) {
  return (
    <ul className="mk-grid" data-testid="products">
      {items.map((p) => {
        const { tone, letter } = subjectHead(p.subject);
        return (
          <li key={p.id} className="mk-card">
            <div className={`mk-band graph tone-${tone}`}>
              <span>{subjects.find((s) => s.slug === p.subject)?.name ?? p.subject}</span>
              <Letter name={letter} tone={tone === 'sun' ? 'cobalt' : 'sun'} />
            </div>
            <div className="mk-body">
              <h2>
                <Link href={`/agora/${p.id}`}>{p.title}</Link>
              </h2>
              <p>
                {T.kind[p.kind]}, {size(p)}
              </p>
              <p className="hint">
                {T.by} {p.teacher.name}
              </p>
              <Stars rating={p.rating} reviews={p.reviews} />
              <strong className="mk-price">{T.euro(p.priceCents)}</strong>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
