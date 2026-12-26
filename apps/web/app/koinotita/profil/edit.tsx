'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { useMe } from '@/lib/community';
import { ProfileForm } from '../profile-form';

export function Edit() {
  const me = useMe(true);
  if (me?.state !== 'ok') return null;
  return (
    <>
      <ProfileForm was={me.profile} />
      <p>
        <Link href="/koinotita/apofaseis" className="com-link">
          {el.community.decisions.title}
        </Link>
      </p>
    </>
  );
}
