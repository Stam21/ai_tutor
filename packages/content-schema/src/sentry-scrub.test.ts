/* eslint-disable @typescript-eslint/no-explicit-any */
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

  it('scrubs a transaction fixture recursively', () => {
    const e: any = scrubEvent({
      type: 'transaction',
      transaction: '/link?token=SECRET',
      request: {
        url: 'https://x.gr/a?token=SECRET',
        headers: { referer: 'https://x.gr/b?token=SECRET#h' },
      },
      contexts: {
        trace: {
          data: {
            'url.full': 'https://x.gr/a?token=SECRET',
            'http.query': '?token=SECRET',
            'url.query': 'token=SECRET',
          },
        },
      },
      spans: [
        {
          description: 'GET https://x.gr/a?token=SECRET',
          data: { 'http.url': 'https://x.gr/a?token=SECRET', 'url.query': 'token=SECRET' },
        },
      ],
      logentry: { message: 'hi %s', params: ['kid@example.com'] },
      extra: { a: { b: ['mom@example.com'] } },
      tags: { who: 'kid@example.com' },
      breadcrumbs: [{ data: { body: { email: 'kid@example.com' } } }],
      exception: {
        values: [{ value: 'failed at https://x.gr/c?token=SECRET for kid@example.com' }],
      },
    });
    const json = JSON.stringify(e);
    expect(json).not.toMatch(/SECRET|example\.com/);
    expect(e.request.headers.referer).toBe('https://x.gr/b');
    expect(e.spans[0].description).toBe('GET https://x.gr/a');
    expect(e.contexts.trace.data['http.query']).toBeUndefined();
  });

  it('never throws on malformed input', () => {
    expect(() => scrubEvent({ message: { formatted: 'x' } })).not.toThrow();
    expect(() => scrubEvent({ breadcrumbs: [null] })).not.toThrow();
    const e: any = scrubEvent({ breadcrumbs: [null], user: { id: 'u' }, request: { url: 'x' } });
    expect(e.user).toEqual({ id: 'u' });
  });
});

it('email regex ignores scoped package paths', () => {
  const e = scrubEvent({
    a: '/app/node_modules/@sentry/core/build/x.js',
    b: 'kid@example.com',
    c: 'Mom <mom@ex.gr>',
  } as any) as any;
  expect(e.a).toBe('/app/node_modules/@sentry/core/build/x.js');
  expect(e.b).toBe('[email]');
  expect(e.c).toBe('Mom <[email]>');
});
