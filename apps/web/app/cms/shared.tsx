import { el } from '@ai-tutor/i18n';

export const isStaff = (role?: string | null) => role === 'admin' || role === 'author';

export type Subject = { slug: string; name: string };
export type Row = {
  id: number;
  title: string;
  subject: string;
  difficulty: number;
  status: string;
  updatedAt: string;
  ownerId?: string | null; // the teacher who sells it
};

export const statusLabel: Record<string, string> = {
  draft: el.cms.statusDraft,
  review: el.cms.statusReview,
  published: el.cms.statusPublished,
  archived: el.cms.statusArchived,
};

export const Badge = ({ status }: { status: string }) => (
  <span className={`badge badge-${status}`}>{statusLabel[status] ?? status}</span>
);
