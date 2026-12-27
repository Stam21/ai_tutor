import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { ProfileGate } from './profile-gate';
import { SiteHeader } from './site-header';
import { CookieNotice } from './cookie-notice';
import '@fontsource-variable/geologica';
import '@fontsource-variable/noto-sans'; // has polytonic Greek, needed for Αρχαία
import './globals.css';

export const metadata: Metadata = { title: el.appName, description: el.tagline };
export const viewport: Viewport = { themeColor: '#2b3fe0' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="el">
      <body>
        <SiteHeader />
        <main id="main">{children}</main>
        <footer className="footer">
          <strong>{el.appName}</strong>
          <div className="row">
            <Link href="/lysari">{el.nav.lysari}</Link>
            <Link href="/monomaxies">{el.nav.battles}</Link>
            <Link href="/apodrasi">{el.nav.escape}</Link>
            <Link href="/voitheia">{el.help.title}</Link>
            <Link href="/oroi">{el.legal.terms}</Link>
            <Link href="/aporrito">{el.legal.privacy}</Link>
          </div>
          <small>{el.footer.copyright(new Date().getFullYear())}</small>
        </footer>
        <ProfileGate />
        <CookieNotice />
      </body>
    </html>
  );
}
