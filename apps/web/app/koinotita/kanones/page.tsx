import type { Metadata } from 'next';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { PageHead } from '../../letters';

const T = el.community.rules;
export const metadata: Metadata = { title: `${T.title} | ${el.appName}` };

/** Open to everyone, also without an account. */
export default function Page() {
  return (
    <>
      <PageHead title={T.title} tone="sun" letter="pi" />
      <p className="draft" role="note">
        {T.draft}
      </p>
      <ol className="com-rules">
        {T.items.map(([name, text]) => (
          <li key={name} className="card">
            <h2>{name}</h2>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <h2>{T.howTitle}</h2>
      <ul className="com-how">
        {T.how.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <h2>{T.contactTitle}</h2>
      <p>{T.contact}</p>
      <p>
        <Link href="/koinotita/apofaseis" className="com-link">
          {T.mine}
        </Link>
      </p>
    </>
  );
}
