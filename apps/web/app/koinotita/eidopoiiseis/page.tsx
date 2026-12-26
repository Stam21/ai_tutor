import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Notices } from './notices';

export const metadata: Metadata = { title: `${el.community.notices.title} | ${el.appName}` };

export default function Page() {
  return <Notices />;
}
