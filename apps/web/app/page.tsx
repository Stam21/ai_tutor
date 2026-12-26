import { cookies } from 'next/headers';
import { api, sessionUser, solvedIds, subjects, type Card } from '@/lib/lysari';
import { Home } from './home';
import { Landing } from './landing';

export default async function Page() {
  const cookie = (await cookies()).toString();
  // Without the API the page still works, only without its lists.
  const [user, items, list, solved] = await Promise.all([
    sessionUser(cookie).catch(() => null),
    api<{ items: Card[] }>('/exercises?limit=8').then(
      (r) => r.items,
      () => [],
    ),
    subjects().catch(() => []),
    solvedIds(cookie),
  ]);
  return user ? (
    <Home name={user.name} items={items} solved={solved} />
  ) : (
    <Landing items={items} subjects={list} />
  );
}
