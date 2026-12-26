import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { el } from '@ai-tutor/i18n';
import { Thread } from './thread';

export const metadata: Metadata = { title: `${el.community.title} | ${el.appName}` };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voitheia?: string | string[] }>;
}) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  return <Thread id={Number(id)} help={(await searchParams).voitheia === '1'} />;
}
