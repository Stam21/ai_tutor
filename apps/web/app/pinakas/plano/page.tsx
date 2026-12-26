import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Plan } from './plan';

export const metadata: Metadata = { title: `${el.plan.title} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const { subject } = await searchParams;
  return <Plan slug={typeof subject === 'string' ? subject : undefined} />;
}
