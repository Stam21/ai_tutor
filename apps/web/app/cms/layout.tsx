'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';

// Role is checked before any CMS content renders; the API's AuthorGuard is the real enforcement.
export default function CmsLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const role = data?.user.role;
  const allowed = role === 'admin' || role === 'author';
  useEffect(() => {
    if (isPending) return;
    if (!data) router.replace('/syndesi');
    else if (!allowed) router.replace('/');
  }, [isPending, data, allowed, router]);
  return (
    <div className="cms">
      {allowed ? children : <p role="status">{isPending ? el.cms.loading : el.cms.forbidden}</p>}
    </div>
  );
}
