import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Ask } from './ask';

export const metadata: Metadata = { title: `${el.community.question.askTitle} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ askisi?: string | string[]; omada?: string | string[] }>;
}) {
  const { askisi, omada } = await searchParams;
  return (
    <Ask
      exercise={typeof askisi === 'string' && /^\d{1,9}$/.test(askisi) ? Number(askisi) : undefined}
      group={typeof omada === 'string' ? omada : undefined}
    />
  );
}
