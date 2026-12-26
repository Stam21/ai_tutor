import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Friends } from './friends';

export const metadata: Metadata = { title: `${el.community.friends.title} | ${el.appName}` };

export default function Page() {
  return <Friends />;
}
