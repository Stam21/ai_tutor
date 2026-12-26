import type { ReactNode } from 'react';

/** Sign-in and sign-up form. */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth card">
      <h1>{title}</h1>
      {children}
    </div>
  );
}
