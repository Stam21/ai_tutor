import type { Metadata, Viewport } from 'next';
import { Noto_Sans } from 'next/font/google';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { ProfileGate } from './profile-gate';
import { SiteHeader } from './site-header';
import { CookieNotice } from './cookie-notice';
import './globals.css';

// greek-ext = polytonic, needed for Αρχαία.
const font = Noto_Sans({ subsets: ['greek', 'greek-ext', 'latin'], display: 'swap' });

export const metadata: Metadata = { title: el.appName, description: el.tagline };
export const viewport: Viewport = { themeColor: '#1d4ed8' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="el">
      <body className={font.className}>
        <SiteHeader />
        <main id="main">{children}</main>
        <footer className="footer">
          <div className="row">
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
