import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import {
  childrenOf,
  childrenWithNames,
  inviteStudent,
  isParentOf,
  redeemParentLink,
  requestParentLink,
} from './parent';
import { validateProfile } from './profile';
import { parentLinkToken, user } from './schema';

describe('parent link', () => {
  let db: Db;
  const sent: string[] = [];
  const send = async (_to: string, _s: string, text: string) => void sent.push(text);
  const tokenOf = () => /token=([\w-]+)/.exec(sent.at(-1) ?? '')![1];
  const PE = 'mama@example.com';
  const born = new Date(Date.now() - 16 * 365.25 * 864e5);

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    const mk = (id: string, role: string, extra = {}) =>
      db.insert(user).values({ id, name: id, email: `${id}@example.com`, role, ...extra });
    // students go through validateProfile, as in sign-up: a 15+ gets parentEmail null
    const mkStudent = async (id: string, birthDate: Date) => {
      const r = await validateProfile(db, {
        email: `${id}@example.com`,
        birthDate,
        parentEmail: id === 'kid2' ? 'mama@example.com' : undefined,
        schoolType: 'GEL',
        schoolClass: 'A',
      });
      if (!r.ok) throw new Error(r.error);
      expect(id === 'kid' ? r.profile.parentEmail : 'x').toBe(id === 'kid' ? null : 'x');
      await mk(id, 'student', r.profile);
    };
    await mkStudent('kid', born);
    await mkStudent('kid2', new Date(Date.now() - 13 * 365.25 * 864e5));
    await mk('mama', 'parent');
    await mk('other', 'parent');
  });

  it('links once, then the token is dead', async () => {
    expect((await requestParentLink(db, send, 'kid', PE)).ok).toBe(true);
    const t = tokenOf();
    expect(await redeemParentLink(db, 'mama', t)).toBe(true);
    expect(await redeemParentLink(db, 'mama', t)).toBe(false);
    expect(await childrenOf(db, 'mama')).toEqual(['kid']);
    expect(await isParentOf(db, 'mama', 'kid')).toBe(true);
  });

  it('isParentOf is false for an unlinked parent', async () => {
    expect(await isParentOf(db, 'other', 'kid')).toBe(false);
  });

  it('student account or expired token does not link', async () => {
    await requestParentLink(db, send, 'kid', PE);
    const t = tokenOf();
    expect(await redeemParentLink(db, 'kid2', t)).toBe(false);
    await db.update(parentLinkToken).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await redeemParentLink(db, 'other', t)).toBe(false);
    expect(await isParentOf(db, 'other', 'kid')).toBe(false);
  });

  it('rejects own email and bad email', async () => {
    expect((await requestParentLink(db, send, 'kid', 'kid@example.com')).ok).toBe(false);
    expect((await requestParentLink(db, send, 'kid', 'nope')).ok).toBe(false);
  });

  it('cooldown refuses a second request, then a later one replaces the old token', async () => {
    await db.delete(parentLinkToken);
    expect((await requestParentLink(db, send, 'kid', PE)).ok).toBe(true);
    const old = tokenOf();
    expect((await requestParentLink(db, send, 'kid', PE)).ok).toBe(false);
    await db
      .update(parentLinkToken)
      .set({ expiresAt: new Date(Date.now() + 7 * 864e5 - 11 * 60e3) });
    expect((await requestParentLink(db, send, 'kid', PE)).ok).toBe(true);
    expect(await db.select().from(parentLinkToken)).toHaveLength(1);
    expect(await redeemParentLink(db, 'other', old)).toBe(false);
    expect(await redeemParentLink(db, 'other', tokenOf())).toBe(true);
  });

  it('two concurrent requests send exactly one email', async () => {
    await db.delete(parentLinkToken);
    const before = sent.length;
    const r = await Promise.all([requestParentLink(db, send, 'kid', PE), requestParentLink(db, send, 'kid', PE)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(sent.length - before).toBe(1);
  });

  it('under-15 cannot request', async () => {
    expect((await requestParentLink(db, send, 'kid2', PE)).ok).toBe(false);
  });

  it('children lists only linked students, as {id,name}', async () => {
    expect(await childrenWithNames(db, 'nobody')).toEqual([]);
    expect(await childrenWithNames(db, 'mama')).toEqual([{ id: 'kid', name: 'kid' }]);
  });

  it('invite emails only a 15+ student, once per cooldown, same result otherwise', async () => {
    const mails: { to: string; text: string }[] = [];
    const mail = async (to: string, _s: string, text: string) => void mails.push({ to, text });
    expect(await inviteStudent(db, mail, 'other', 'nobody@example.com')).toEqual({ ok: true });
    expect(await inviteStudent(db, mail, 'mama', 'kid2@example.com')).toEqual({ ok: true });
    expect(mails).toHaveLength(0);
    await db.insert(user).values({ id: 'p3', name: 'p3', email: 'p3@example.com', role: 'parent' });
    expect(await inviteStudent(db, mail, 'p3', 'kid@example.com')).toEqual({ ok: true });
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain('p3@example.com');
    expect(mails[0].text).toContain('/syndesi-gonea?email=');
    await inviteStudent(db, mail, 'p3', 'kid@example.com');
    expect(mails).toHaveLength(1);
    expect((await inviteStudent(db, mail, 'kid', 'kid@example.com')).ok).toBe(false);
  });

  it('invite strips links and caps the parent name', async () => {
    const mails: string[] = [];
    const mail = async (_t: string, _s: string, text: string) => void mails.push(text);
    await db
      .insert(user)
      .values({
        id: 'p4',
        name: 'Evil http://phish.gr www.bad.com ' + 'x'.repeat(100),
        email: 'p4@example.com',
        role: 'parent',
      });
    await inviteStudent(db, mail, 'p4', 'kid@example.com');
    expect(mails[0]).not.toMatch(/phish|www\./);
    expect(mails[0].split(' (')[0].length).toBeLessThanOrEqual(60);
  });

  it('a parent cannot request a link', async () => {
    expect((await requestParentLink(db, send, 'mama', PE)).ok).toBe(false);
  });
});
