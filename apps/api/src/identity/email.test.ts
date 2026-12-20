import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb, type Db } from '../db';
import { sendConsentRequest } from './consent';
import { defaultEmail } from './email';
import { requestParentLink } from './parent';
import { validateProfile } from './profile';
import { user } from './schema';

describe('resend email', () => {
  let db: Db;
  const PE = 'mama-secret@example.com';

  beforeAll(async () => {
    vi.stubEnv('RESEND_API_KEY', 're_key');
    vi.stubEnv('EMAIL_FROM', 'noreply@example.com');
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    const r = await validateProfile(db, {
      email: 'kid@example.com',
      birthDate: new Date(Date.now() - 16 * 365.25 * 864e5),
      schoolType: 'GEL',
      schoolClass: 'A',
    });
    if (!r.ok) throw new Error(r.error);
    await db.insert(user).values({ id: 'kid', name: 'kid', email: 'kid@example.com', role: 'student', ...r.profile });
  });
  afterEach(() => vi.restoreAllMocks());

  it('sends the consent email once to Resend', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    await sendConsentRequest(db, defaultEmail, { id: 'kid', name: 'Kid', parentEmail: PE });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_key');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: 'noreply@example.com', to: [PE] });
    expect(body.subject).toBeTruthy();
    expect(body.text).toContain('token=');
  });

  it('logs a 5xx without address or body, and a resend then works', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad', { status: 503 })));
    const first = await requestParentLink(db, defaultEmail, 'kid', PE);
    expect(first.ok).toBe(false);
    const logged = JSON.stringify(err.mock.calls);
    expect(logged).toContain('503');
    expect(logged).not.toContain(PE);
    expect(logged).not.toContain('token=');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    expect((await requestParentLink(db, defaultEmail, 'kid', PE)).ok).toBe(true);
  });
});
