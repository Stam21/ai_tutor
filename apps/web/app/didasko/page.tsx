import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Teach } from './teach';

export const metadata: Metadata = {
  title: `${el.market.teach.title} | ${el.appName}`,
  description: el.market.teach.intro,
};

export default function Page() {
  return <Teach />;
}
