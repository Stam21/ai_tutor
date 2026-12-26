import { el } from '@ai-tutor/i18n';
import { AcceptLink } from './accept-link';
import { PageHead } from '../../page-head';

export default async function AcceptParentLink({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="pd">
      <PageHead title={el.parent.acceptTitle} />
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
