import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Queue } from './queue';

export const metadata: Metadata = { title: `${el.community.moderation.title} | ${el.appName}` };

export default function Page() {
  return <Queue />;
}
