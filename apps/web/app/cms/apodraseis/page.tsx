import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { RoomList } from './room-list';

export const metadata: Metadata = { title: `${el.cmsRooms.title} | ${el.appName}` };

export default function Page() {
  return <RoomList />;
}
