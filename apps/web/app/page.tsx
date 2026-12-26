import { cookies } from 'next/headers';
import { sessionUser } from '@/lib/lysari';
import { Home } from './home';
import { Landing } from './landing';

export default async function Page() {
  // Without the API the landing page still works.
  const user = await sessionUser((await cookies()).toString()).catch(() => null);
  return user ? <Home name={user.name} /> : <Landing />;
}
