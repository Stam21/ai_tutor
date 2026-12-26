import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Groups } from './groups';

export const metadata: Metadata = { title: `${el.community.group.title} | ${el.appName}` };

export default function Page() {
  return <Groups />;
}
