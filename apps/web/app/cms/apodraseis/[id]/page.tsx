import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { RoomEditor } from '../room-editor';

export const metadata: Metadata = { title: `${el.cmsRooms.edit} | ${el.appName}` };

/** /cms/apodraseis/neo starts a new room. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoomEditor id={id === 'neo' ? undefined : id} />;
}
