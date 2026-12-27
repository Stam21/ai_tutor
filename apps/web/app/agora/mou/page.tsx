import type { Metadata } from 'next';
import { Suspense } from 'react';
import { el } from '@ai-tutor/i18n';
import { Mine } from './mine';

export const metadata: Metadata = { title: `${el.market.mine.title} | ${el.appName}` };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Mine />
    </Suspense>
  );
}
