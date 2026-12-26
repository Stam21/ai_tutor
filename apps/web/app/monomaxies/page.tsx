import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Battles } from './battles';

export const metadata: Metadata = { title: `${el.battle.title} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kodikos?: string | string[] }>;
}) {
  const { kodikos } = await searchParams;
  return <Battles code={typeof kodikos === 'string' ? kodikos : undefined} />;
}
