import { el } from '@ai-tutor/i18n';
import { ConfirmButton } from './confirm-button';

export default async function ParentConsent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <>
      <h1>{el.consent.title}</h1>
      <p>{el.consent.body}</p>
      {token ? <ConfirmButton token={token} /> : <p className="error">{el.consent.invalid}</p>}
    </>
  );
}
