import { el } from '@ai-tutor/i18n';
import { AcceptLink } from './accept-link';

export default async function AcceptParentLink({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="pd">
      <h1>{el.parent.acceptTitle}</h1>
      {token ? (
        <AcceptLink token={token} />
      ) : (
        <p className="error" role="alert" data-testid="accept-error">
          {el.parent.acceptInvalid}
        </p>
      )}
    </div>
  );
}
