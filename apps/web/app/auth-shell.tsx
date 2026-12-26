import type { ReactNode } from 'react';
import { el } from '@ai-tutor/i18n';
import { Letter } from './letters';

/** Sign-in and sign-up: the form next to the letters. */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-side graph" aria-hidden="true">
        <p>{el.landing.title}</p>
        <div>
          <Letter name="omega" tone="mint" className="bob b2" />
          <Letter name="pi" tone="sun" className="bob b1" />
          <Letter name="sigma" tone="coral" className="bob b3" />
        </div>
      </div>
      <div className="auth-form">
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
