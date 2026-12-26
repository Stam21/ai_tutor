import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Edit } from './edit';

export const metadata: Metadata = { title: `${el.community.profile.editTitle} | ${el.appName}` };

export default function Page() {
  return <Edit />;
}
