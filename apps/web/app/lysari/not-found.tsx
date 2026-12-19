import Link from 'next/link';
import { el } from '@ai-tutor/i18n';

export default function NotFound() {
  return (
    <>
      <p>{el.lysari.notFound}</p>
      <Link href="/lysari" className="btn secondary">
        {el.lysari.title}
      </Link>
    </>
  );
}
