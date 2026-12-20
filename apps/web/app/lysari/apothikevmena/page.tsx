import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { Breadcrumb } from '../breadcrumb';
import { LibraryList } from '../library-list';

export const metadata: Metadata = { title: `${el.library.bookmarksTitle} | ${el.appName}` };

export default function Page() {
  return (
    <>
      <Breadcrumb
        items={[{ label: el.lysari.title, href: '/lysari' }, { label: el.library.bookmarksTitle }]}
      />
      <LibraryList kind="bookmarks" />
    </>
  );
}
