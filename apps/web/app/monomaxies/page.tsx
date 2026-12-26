import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Battles } from './battles';

export const metadata: Metadata = { title: `${el.battle.title} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kodikos, mathima, kefalaio } = await searchParams;
  const text = (x?: string | string[]) => (typeof x === 'string' ? x : undefined);
  return <Battles code={text(kodikos)} subject={text(mathima)} chapter={text(kefalaio)} />;
}
