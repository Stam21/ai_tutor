import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import './numbers.css';
import { Numbers } from './numbers';

export const metadata: Metadata = { title: el.numbers.title };

export default function Page() {
  return <Numbers />;
}
