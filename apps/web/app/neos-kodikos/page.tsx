import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { NewPassword } from './new-password';

export const metadata: Metadata = { title: `${el.newPassword.title} | ${el.appName}` };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return <NewPassword token={typeof token === 'string' ? token : undefined} />;
}
