import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { DecisionsPage } from '../decisions';

export const metadata: Metadata = { title: `${el.community.decisions.title} | ${el.appName}` };

export default function Page() {
  return <DecisionsPage />;
}
