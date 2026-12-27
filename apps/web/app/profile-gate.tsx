'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { authClient } from '@/lib/auth-client';

export const PROFILE_PATH = '/sinexeia-profilou';
const ALLOWED = [PROFILE_PATH, '/oroi', '/aporrito', '/voitheia', '/epivevaiosi-email'];

// Keeps needs_profile users on the completion page until the profile is saved.
export function ProfileGate() {
  const router = useRouter();
  const path = usePathname();
  const { data } = authClient.useSession();
  const blocked = data?.user.consentStatus === 'needs_profile' && !ALLOWED.includes(path);
  useEffect(() => {
    if (blocked) router.replace(PROFILE_PATH);
  }, [blocked, router]);
  return null;
}
