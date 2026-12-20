import { describe, expect, it } from 'vitest';
import { scrubEvent } from './sentry-scrub';

describe('scrubEvent', () => {
  it('removes PII from a fixture event', () => {
    const e: any = scrubEvent({
      message: 'login failed for kid@example.com',
      request: {
        url: 'https://x.gr/link?token=abc',
        query_string: 'token=abc',
        data: { password: 'p' },
        cookies: { s: '1' },
        headers: { Authorization: 'Bearer z', Cookie: 'a=b', 'User-Agent': 'ua' },
      },
      breadcrumbs: [{ message: 'sent to mom@example.com', data: { url: '/consent?t=1' } }],
      user: { id: 'u1', email: 'kid@example.com', ip_address: '1.1.1.1' },
    });
    expect(e.message).toBe('login failed for [email]');
    expect(e.request).toEqual({ url: 'https://x.gr/link', headers: { 'User-Agent': 'ua' } });
    expect(e.breadcrumbs[0].message).toBe('sent to [email]');
    expect(e.breadcrumbs[0].data.url).toBe('/consent');
    expect(e.user).toEqual({ id: 'u1' });
  });
});
