import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Escape } from './escape';

export const metadata: Metadata = { title: `${el.escape.title} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kodikos?: string | string[] }>;
}) {
  const { kodikos } = await searchParams;
  return <Escape code={typeof kodikos === 'string' ? kodikos : undefined} />;
}
