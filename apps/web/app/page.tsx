import { cookies } from 'next/headers';
import { nextStep, sessionUser, subjects } from '@/lib/lysari';
import { Home } from './home';
import { Landing } from './landing';

export default async function Page() {
  // Without the API the landing page still works.
  const cookie = (await cookies()).toString();
  const user = await sessionUser(cookie).catch(() => null);
  if (!user) return <Landing />;
  const [next, list] = await Promise.all([nextStep(cookie), subjects()]).catch(
    () => [null, []] as const,
  );
  const subject = list.find((s) => s.slug === next?.subject)?.name;
  return <Home name={user.name} next={next && { ...next, subject }} />;
}
