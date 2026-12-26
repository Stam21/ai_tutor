import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Questions } from './questions';

export const metadata: Metadata = { title: `${el.community.title} | ${el.appName}` };

export default function Page() {
  return <Questions />;
}
