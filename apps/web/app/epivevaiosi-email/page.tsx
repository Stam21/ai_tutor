import type { Metadata } from 'next';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { PageHead } from '../letters';

const T = el.confirmEmail;
export const metadata: Metadata = { title: `${T.title} | ${el.appName}` };

/** Where the link of the confirmation email ends, with ?error= when it has expired. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  return (
    <>
      <PageHead title={T.title} tone="mint" letter="omega" />
      <p className={error ? 'error' : undefined}>{error ? T.expired : T.done}</p>
      <p>
        <Link className="btn" href={error ? '/logariasmos' : '/'}>
          {error ? T.toAccount : T.goOn}
        </Link>
      </p>
    </>
  );
}
