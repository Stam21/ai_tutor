import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { ESCAPE_ROOMS } from '@ai-tutor/content-schema/escape-rooms';
import { Escape } from './escape';

export const metadata: Metadata = { title: `${el.escape.title} | ${el.appName}` };

// The rooms are read on the server: the browser gets titles and stories, never the answers.
const ROOMS = ESCAPE_ROOMS.map(({ id, title, subjects, story }) => ({
  id,
  title,
  subjects,
  story,
}));

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kodikos?: string | string[] }>;
}) {
  const { kodikos } = await searchParams;
  return <Escape rooms={ROOMS} code={typeof kodikos === 'string' ? kodikos : undefined} />;
}
