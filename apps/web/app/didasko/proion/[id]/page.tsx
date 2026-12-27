import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { el } from '@ai-tutor/i18n';
import { ProductEditor } from './product-editor';

export const metadata: Metadata = { title: `${el.market.teach.title} | ${el.appName}` };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ eidos?: string | string[] }>;
}) {
  const { id } = await params;
  if (id !== 'neo' && !/^\d{1,9}$/.test(id)) notFound();
  const { eidos } = await searchParams;
  return (
    <ProductEditor
      id={id === 'neo' ? null : Number(id)}
      kind={eidos === 'roadmap' ? 'roadmap' : 'pack'}
    />
  );
}
