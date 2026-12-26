import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Group } from './group';

export const metadata: Metadata = { title: `${el.community.group.title} | ${el.appName}` };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Group id={(await params).id} />;
}
