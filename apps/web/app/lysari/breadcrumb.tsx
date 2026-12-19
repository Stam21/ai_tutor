import Link from 'next/link';
import { el } from '@ai-tutor/i18n';

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label={el.lysari.breadcrumb} className="hint">
      <ol className="crumbs">
        {items.map((it, i) => (
          <li key={i} aria-current={it.href ? undefined : 'page'}>
            {it.href ? <Link href={it.href}>{it.label}</Link> : it.label}
          </li>
        ))}
      </ol>
    </nav>
  );
}
