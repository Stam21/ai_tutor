import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Member } from './member';

export const metadata: Metadata = { title: `${el.community.title} | ${el.appName}` };

export default async function Page({ params }: { params: Promise<{ nick: string }> }) {
  return <Member nickname={decodeURIComponent((await params).nick)} />;
}
