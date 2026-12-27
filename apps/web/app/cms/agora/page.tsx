import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import '../../agora/market.css';
import { MarketDesk } from './desk';

export const metadata: Metadata = { title: el.market.desk.title };

export default function Page() {
  return <MarketDesk />;
}
