import { el } from '@ai-tutor/i18n';

export function LegalDraft({ title }: { title: string }) {
  return (
    <>
      <h1>{title}</h1>
      <p className="draft" role="note">
        {el.legal.draftBanner}
      </p>
      <p>{el.legal.draftBody}</p>
    </>
  );
}
