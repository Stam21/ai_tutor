'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { isStaff } from './shared';

/** An approved teacher of the marketplace may use the exercise editor, and nothing else in the CMS. */
const FOR_TEACHERS = /^\/cms(\/neo|\/\d+)?$/;

// Role is checked before any CMS content renders; the API's guards are the real enforcement.
export default function CmsLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const { data, isPending } = authClient.useSession();
  const [teacher, setTeacher] = useState<boolean>();
  const staff = isStaff(data?.user.role);
  const ask = !!data && !staff;
  useEffect(() => {
    if (!ask) return;
    fetch('/api/market/teacher')
      .then(async (r) => setTeacher(r.ok && (await r.json()).state === 'approved'))
      .catch(() => setTeacher(false));
  }, [ask]);
  const pending = isPending || (ask && teacher === undefined);
  const allowed = staff || (!!teacher && FOR_TEACHERS.test(path));
  useEffect(() => {
    if (pending) return;
    if (!data) router.replace('/syndesi');
    else if (!allowed) router.replace('/');
  }, [pending, data, allowed, router]);
  return (
    <div className="cms">
      {allowed ? children : <p role="status">{pending ? el.cms.loading : el.cms.forbidden}</p>}
    </div>
  );
}
