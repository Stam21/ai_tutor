'use client';

import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';

// New OAuth users land on /sinexeia-profilou via ProfileGate (consentStatus needs_profile).
export function SocialButtons() {
  const go = (provider: 'google' | 'apple') =>
    authClient.signIn.social({ provider, callbackURL: '/pinakas' });
  return (
    <div className="social">
      <button type="button" className="btn secondary" onClick={() => go('google')}>
        {el.form.continueGoogle}
      </button>
      <button type="button" className="btn secondary" onClick={() => go('apple')}>
        {el.form.continueApple}
      </button>
      <p className="hint or">{el.form.or}</p>
    </div>
  );
}
