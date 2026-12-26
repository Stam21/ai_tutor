import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Chat } from './chat';

export const metadata: Metadata = { title: `${el.community.chat.log} | ${el.appName}` };

export default async function Page({ params }: { params: Promise<{ nick: string }> }) {
  return <Chat nickname={decodeURIComponent((await params).nick)} />;
}
