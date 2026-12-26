import { el } from '@ai-tutor/i18n';
import { ConfirmButton } from './confirm-button';
import { PageHead } from '../../letters';

export default async function ParentConsent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <>
      <PageHead title={el.consent.title} tone="cobalt" letter="omega" />
      <p>{el.consent.body}</p>
      {token ? <ConfirmButton token={token} /> : <p className="error">{el.consent.invalid}</p>}
    </>
  );
}
