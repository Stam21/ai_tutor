import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Invitation } from './invitation';

export const metadata: Metadata = { title: `${el.invite.title} | ${el.appName}` };

export default function Page() {
  return <Invitation />;
}
