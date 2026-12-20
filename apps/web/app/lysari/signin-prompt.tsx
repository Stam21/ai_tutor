import Link from 'next/link';
import { el } from '@ai-tutor/i18n';

export function SignInPrompt({ message = el.library.signIn }: { message?: string }) {
  return (
    <div className="notice lib-empty" data-testid="library-signin">
      <p>{message}</p>
      <div className="row">
        <Link href="/syndesi" className="btn">
          {el.nav.signIn}
        </Link>
        <Link href="/eggrafi" className="btn secondary">
          {el.nav.signUp}
        </Link>
      </div>
    </div>
  );
}
