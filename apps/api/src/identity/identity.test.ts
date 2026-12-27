import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { seedCurriculum } from '../curriculum/seed';
import { createAuth, type Auth } from './auth';
import { confirmConsent } from './consent';
import { ageOn, completeProfile, validateProfile } from './profile';
import { session, user } from './schema';

const yearsAgo = (y: number, extraDays = 0) => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - y);
  d.setUTCDate(d.getUTCDate() + extraDays);
  return d.toISOString().slice(0, 10);
};

describe('ageOn', () => {
  it('counts a birthday only once it has happened', () => {
    const today = new Date('2026-12-06T10:00:00Z');
    expect(ageOn(new Date('2011-12-06'), today)).toBe(15);
    expect(ageOn(new Date('2011-12-07'), today)).toBe(14);
  });
});

describe('validateProfile', () => {
  let cdb: Db;
  beforeAll(async () => {
    cdb = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(cdb);
  });
  const base = {
    email: 'kid@example.com',
    schoolType: 'GEL',
    schoolClass: 'C',
    orientationGroup: 'sciences',
  };
  it('rejects a group that does not exist in that class', async () => {
    const v = async (x: object) => (await validateProfile(cdb, { ...base, ...x })).ok;
    expect(await v({ birthDate: yearsAgo(17), schoolClass: 'B', orientationGroup: 'health' })).toBe(
      false,
    );
    expect(
      await v({ birthDate: yearsAgo(15), schoolClass: 'A', orientationGroup: 'sciences' }),
    ).toBe(false);
    expect(await v({ birthDate: yearsAgo(17), orientationGroup: null })).toBe(false);
    expect(await v({ birthDate: yearsAgo(17) })).toBe(true);
  });
  it('requires a parent email (not their own) under 15', async () => {
    const young = { ...base, schoolClass: 'A', orientationGroup: null, birthDate: yearsAgo(15, 1) };
    expect((await validateProfile(cdb, young)).ok).toBe(false);
    expect((await validateProfile(cdb, { ...young, parentEmail: 'KID@example.com' })).ok).toBe(
      false,
    );
    const ok = await validateProfile(cdb, { ...young, parentEmail: 'parent@example.com' });
    expect(ok.ok && ok.profile.consentStatus).toBe('pending');
  });
});

describe('sign-up and parent consent (embedded Postgres)', () => {
  let db: Db;
  let auth: Auth;
  const sent: string[] = []; // consent requests
  const links = { confirm: '', reset: '' }; // the last of each

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    auth = createAuth(db, async (_to, _subject, text) => {
      if (text.includes('/verify-email?')) links.confirm = text;
      else if (text.includes('/neos-kodikos?')) links.reset = text;
      else sent.push(text);
    });
  });

  const signUp = (email: string, birthDate: string, extra: Record<string, unknown> = {}) =>
    auth.api.signUpEmail({
      body: {
        name: 'Μαρία',
        email,
        password: 'kodikos123',
        birthDate,
        schoolType: 'GEL',
        schoolClass: 'A',
        ...extra,
      } as never,
    });

  it('16-year-old needs no consent and no email is sent', async () => {
    const res = await signUp('a@example.com', yearsAgo(16));
    const [row] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect(row.consentStatus).toBe('not_required');
    expect(sent).toHaveLength(0);
  });

  it('confirms the address with the emailed link', async () => {
    const res = await signUp('confirm@example.com', yearsAgo(16));
    const row = async () => (await db.select().from(user).where(eq(user.id, res.user.id)))[0];
    expect((await row()).emailVerified).toBe(false);
    const open = await auth.handler(new Request(/http\S+/.exec(links.confirm)![0]));
    expect([open.status, open.headers.get('location')]).toEqual([302, '/epivevaiosi-email']);
    expect((await row()).emailVerified).toBe(true);
  });

  it('a forgotten password: one link, used once, ends every session', async () => {
    const email = 'forgot@example.com';
    const { user: u } = await signUp(email, yearsAgo(16));
    const sessions = () => db.select().from(session).where(eq(session.userId, u.id));
    expect(await sessions()).toHaveLength(1);
    const ask = (e: string) => auth.api.requestPasswordReset({ body: { email: e } });
    const known = await ask(email);
    const token = /token=(\S+)/.exec(links.reset)![1];
    links.reset = '';
    expect(await ask('nobody@example.com')).toEqual(known);
    expect(links.reset).toBe('');
    const reset = (newPassword: string) => auth.api.resetPassword({ body: { newPassword, token } });
    await expect(reset('short')).rejects.toThrow();
    await reset('neos-kodikos-1');
    expect(await sessions()).toHaveLength(0);
    await expect(reset('neos-kodikos-2')).rejects.toThrow();
    const signIn = (password: string) => auth.api.signInEmail({ body: { email, password } });
    await expect(signIn('kodikos123')).rejects.toThrow();
    expect((await signIn('neos-kodikos-1')).user.id).toBe(u.id);
  });

  it('client cannot set role or consentStatus itself', async () => {
    const res = await signUp('b@example.com', yearsAgo(16), {
      role: 'admin',
      consentStatus: 'granted',
    });
    const [row] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect(row.role).toBe('student');
  });

  it('update-user cannot change birthDate or parentEmail', async () => {
    const email = 'lock@example.com';
    const bd = yearsAgo(14);
    const res = await signUp(email, bd, { parentEmail: 'mama@example.com' });
    const headers = {
      'content-type': 'application/json',
      origin: process.env.WEB_URL ?? 'http://localhost:3000',
    };
    const login = await auth.handler(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email, password: 'kodikos123' }),
      }),
    );
    const cookie = login.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    for (const body of [
      { parentEmail: 'me@example.com' },
      { birthDate: yearsAgo(20) },
      'str',
      [1],
      null,
    ]) {
      const r = await auth.handler(
        new Request('http://localhost:3000/api/auth/update-user', {
          method: 'POST',
          headers: { ...headers, cookie },
          body: JSON.stringify(body),
        }),
      );
      expect(r.status).toBe(400);
    }
    const [row] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect(row.parentEmail).toBe('mama@example.com');
    expect(row.birthDate?.toISOString().slice(0, 10)).toBe(bd);
  });

  it('14-year-old is pending until the parent confirms once', async () => {
    const res = await signUp('c@example.com', yearsAgo(14), { parentEmail: 'mama@example.com' });
    const token = /token=([\w-]+)/.exec(sent.at(-1) ?? '')?.[1];
    expect(token).toBeTruthy();

    expect(await confirmConsent(db, 'wrong-token-wrong-token')).toBe(false);
    expect(await confirmConsent(db, token!)).toBe(true);
    expect(await confirmConsent(db, token!)).toBe(false);

    const [row] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect(row.consentStatus).toBe('granted');
  });

  it('under-15 without parent email is rejected', async () => {
    await expect(signUp('d@example.com', yearsAgo(14))).rejects.toThrow();
  });

  it('parent sign-up needs adultConfirmed, then has no consent flow', async () => {
    const parent = { name: 'Γονέας', password: 'kodikos123' };
    await expect(
      auth.api.signUpEmail({
        body: { ...parent, email: 'g0@example.com', accountType: 'parent' } as never,
      }),
    ).rejects.toThrow();
    const before = sent.length;
    const res = await auth.api.signUpEmail({
      body: {
        ...parent,
        email: 'g1@example.com',
        accountType: 'parent',
        adultConfirmed: true,
        birthDate: yearsAgo(14),
        parentEmail: 'x@example.com',
        schoolType: 'gel',
        schoolClass: 'A',
        orientationGroup: 'g1',
      } as never,
    });
    const [row] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect([row.role, row.consentStatus]).toEqual(['parent', 'not_required']);
    expect([
      row.birthDate,
      row.parentEmail,
      row.schoolType,
      row.schoolClass,
      row.orientationGroup,
    ]).toEqual([null, null, null, null, null]);
    expect(sent).toHaveLength(before);
    // update-user cannot promote or demote
    const headers = {
      'content-type': 'application/json',
      origin: process.env.WEB_URL ?? 'http://localhost:3000',
    };
    const login = await auth.handler(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: 'g1@example.com', password: 'kodikos123' }),
      }),
    );
    const cookie = login.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    for (const body of [{ role: 'admin' }, { accountType: 'student' }]) {
      await auth.handler(
        new Request('http://localhost:3000/api/auth/update-user', {
          method: 'POST',
          headers: { ...headers, cookie },
          body: JSON.stringify(body),
        }),
      );
    }
    const [after] = await db.select().from(user).where(eq(user.id, res.user.id));
    expect(after.role).toBe('parent');
  });

  describe('OAuth profile completion', () => {
    it('completing as a parent sets the parent role', async () => {
      await db.insert(user).values({
        id: 'oparent',
        name: 'O',
        email: 'oparent@example.com',
        consentStatus: 'needs_profile',
      });
      expect(
        (await completeProfile(db, async () => {}, 'oparent', { accountType: 'parent' })).ok,
      ).toBe(false);
      const res = await completeProfile(db, async () => {}, 'oparent', {
        accountType: 'parent',
        adultConfirmed: true,
      });
      expect(res.ok).toBe(true);
      const [row] = await db.select().from(user).where(eq(user.id, 'oparent'));
      expect([row.role, row.consentStatus]).toEqual(['parent', 'not_required']);
    });

    const oauthUser = async (id: string) => {
      await db.insert(user).values({
        id,
        name: 'Νίκος',
        email: `${id}@example.com`,
        consentStatus: 'needs_profile',
      });
    };
    const profile = { schoolType: 'GEL', schoolClass: 'A' };

    it('16-year-old is completed without consent', async () => {
      await oauthUser('o16');
      const before = sent.length;
      const res = await completeProfile(db, async () => {}, 'o16', {
        ...profile,
        birthDate: yearsAgo(16),
      });
      expect(res).toEqual({ ok: true, consentStatus: 'not_required' });
      expect(sent).toHaveLength(before);
    });

    it('14-year-old needs a parent email, then goes pending and mails the parent', async () => {
      await oauthUser('o14');
      const body = { ...profile, birthDate: yearsAgo(14) };
      const mail: string[] = [];
      const send = async (_t: string, _s: string, text: string) => void mail.push(text);
      expect((await completeProfile(db, send, 'o14', body)).ok).toBe(false);
      const res = await completeProfile(db, send, 'o14', { ...body, parentEmail: 'p@example.com' });
      expect(res).toEqual({ ok: true, consentStatus: 'pending' });
      expect(mail).toHaveLength(1);
      expect(
        (await completeProfile(db, send, 'o14', { ...body, parentEmail: 'p@example.com' })).ok,
      ).toBe(false);
    });
  });
});
