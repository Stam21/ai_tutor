// The community of the preview: same routes and rules as apps/api/src/community, with a few invented members.
// shortcut: strikes do not grow into mutes here, and pictures are not kept; the API's own tests cover both.
import { checkText } from '@ai-tutor/content-schema/text-filter';
import type { Face, Post, Profile } from '../lib/community';

type Json = Record<string, unknown>;
type Reply = [status: number, body?: unknown];
type Member = Profile & { id: string; staff: boolean; schoolClass: string };
type Stored = {
  id: number;
  thread: number | null;
  group: string | null;
  author: string | null;
  subject: string | null;
  chapterId: number | null;
  exerciseId: number | null;
  title: string;
  body: string;
  status: 'visible' | 'held' | 'removed';
  votes: string[];
  acceptedId: number | null;
  createdAt: string;
};
type Case = {
  id: number;
  kind: string;
  target: string;
  subject: string | null;
  reporter: string | null;
  reason: string;
  note: string;
  quote: string;
  decision: string | null;
  decidedAt: string | null;
  createdAt: string;
};
export type Community = {
  members: Member[];
  posts: Stored[];
  friends: { from: string; to: string; accepted: boolean }[];
  blocks: { by: string; id: string }[];
  groups: { id: string; name: string; code: string; owner: string; members: string[] }[];
  messages: {
    id: number;
    from: string;
    to: string;
    body: string | null;
    read: boolean;
    createdAt: string;
  }[];
  cases: Case[];
  outside: Record<string, Json>; // settings by member; the preview sends nothing
  notices: {
    id: number;
    to: string;
    kind: string;
    from: string | null;
    data: Json;
    read: boolean;
    createdAt: string;
  }[];
};

const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 36e5).toISOString();
const member = (
  id: string,
  nickname: string,
  avatar: string,
  over: Partial<Member> = {},
): Member => ({
  ...{ id, nickname, avatar, staff: false, schoolClass: 'C', subjects: ['math', 'physics'] },
  ...{ showClass: true, showSubjects: true, showBadges: true, showRating: true, ...over },
});
const post = (id: number, author: string, body: string, over: Partial<Stored> = {}): Stored => ({
  ...{
    id,
    author,
    body,
    thread: null,
    group: null,
    subject: null,
    chapterId: null,
    exerciseId: null,
  },
  ...{ title: '', status: 'visible', votes: [], acceptedId: null, createdAt: at(50 - id), ...over },
});
export const communityStart = (): Community => ({
  members: [
    member('student', 'Μαίρη_Κ', 'omega-coral'),
    member('nikos', 'nikos.k', 'delta-mint'),
    member('eleni', 'Ελένη7', 'sigma-sky', { subjects: ['ngl', 'latin'], showRating: false }),
    member('petros', 'πέτρος_β', 'phi-sun', { schoolClass: 'B' }),
    member('moderator', 'Συντονιστής', 'pi-sun', { staff: true, subjects: [] }),
  ],
  posts: [
    post(
      1,
      'nikos',
      "Σε ασκήσεις ύπαρξης μπερδεύομαι. Αν μου ζητούν $f'(\\xi)=0$ πάω με Rolle, αλλά αν δεν ισχύει $f(\\alpha)=f(\\beta)$;",
      {
        ...{ title: 'Πότε εφαρμόζω Rolle και πότε Μέσης Τιμής;', subject: 'math' },
        ...{ votes: ['eleni', 'petros'], acceptedId: 2 },
      },
    ),
    post(
      2,
      'student',
      'Ψάξε πρώτα βοηθητική συνάρτηση $g$ με $g(\\alpha)=g(\\beta)$.\n\nΑν δεν βγαίνει, πήγαινε με Μέσης Τιμής σε δύο διαστήματα και σύγκρινε:\n\n$$\\frac{f(\\gamma)-f(\\alpha)}{\\gamma-\\alpha}=\\frac{f(\\beta)-f(\\gamma)}{\\beta-\\gamma}$$',
      {
        ...{ thread: 1, votes: ['nikos', 'eleni', 'petros'] },
      },
    ),
    post(
      3,
      'eleni',
      'Κοίτα και αν η εκφώνηση δίνει τιμές της $f$ σε τρία σημεία. Συνήθως είναι σημάδι για δύο φορές Μέσης Τιμής.',
      {
        thread: 1,
      },
    ),
    post(
      4,
      'student',
      'Στο πρώτο βήμα θέτει $g(x)=u$ αλλά δεν καταλαβαίνω πώς βγαίνει ο τύπος της $f$ μετά. Πρέπει να λύσω πάντα ως προς $x$;',
      {
        ...{ title: 'Κόλλησα στη σύνθεση', subject: 'math', exerciseId: 1 },
      },
    ),
    post(5, 'petros', 'Στο κεκλιμένο με τριβή, η $T$ έχει πάντα φορά προς τα πάνω;', {
      ...{ title: 'Φορά της τριβής σε κεκλιμένο επίπεδο', subject: 'physics', votes: ['student'] },
    }),
    post(6, 'eleni', 'Μπορεί κάποιος να μου στείλει τις σημειώσεις στο insta;', {
      ...{ title: 'Σημειώσεις Λατινικών', subject: 'latin', status: 'held' },
    }),
    post(7, 'nikos', 'Ας λύσουμε ως την Παρασκευή όλη την §2.5 και γράφουμε εδώ όπου κολλάμε.', {
      ...{ title: 'Στόχος της εβδομάδας', group: 'thetikes', subject: 'math' },
    }),
  ],
  friends: [
    { from: 'student', to: 'nikos', accepted: true },
    { from: 'eleni', to: 'student', accepted: false },
  ],
  blocks: [],
  groups: [
    {
      ...{ id: 'thetikes', name: 'Θετικές Γ΄', code: 'XK7PQ2MN', owner: 'nikos' },
      members: ['nikos', 'student', 'petros'],
    },
  ],
  messages: [
    ...[
      ['nikos', 'student', 'Έλυσες την 4 από τα όρια;'],
      ['student', 'nikos', 'Ναι, με συζυγή παράσταση: $\\sqrt{x+a}-3$.'],
      ['nikos', 'student', 'Α, ωραία. Πάμε και μια μονομαχία μετά;'],
    ].map(([from, to, body], i) => ({
      ...{ id: i + 1, from, to, body, read: i < 2, createdAt: at(5 - i) },
    })),
  ],
  outside: {},
  cases: [
    {
      ...{
        id: 1,
        kind: 'post',
        target: '6',
        subject: 'eleni',
        reporter: null,
        reason: 'handle',
        note: '',
      },
      quote: 'Σημειώσεις Λατινικών\n\nΜπορεί κάποιος να μου στείλει τις σημειώσεις στο insta;',
      ...{ decision: null, decidedAt: null, createdAt: at(8) },
    },
    {
      ...{ id: 2, kind: 'post', target: '5', subject: 'petros', reporter: 'nikos', reason: 'spam' },
      ...{ note: 'Το έχει ξαναρωτήσει.', quote: 'Φορά της τριβής σε κεκλιμένο επίπεδο' },
      ...{ decision: null, decidedAt: null, createdAt: at(3) },
    },
    {
      ...{ id: 3, kind: 'post', target: '99', subject: 'student', reporter: null, reason: 'rude' },
      ...{ note: '', quote: 'Μια παλιά απάντηση που αφαιρέθηκε.' },
      ...{ decision: 'remove', decidedAt: at(200), createdAt: at(201) },
    },
  ],
  notices: [
    {
      kind: 'reply',
      from: 'eleni',
      data: { thread: 1, title: 'Πότε εφαρμόζω Rolle και πότε Μέσης Τιμής;' },
    },
    {
      kind: 'accepted_answer',
      from: 'nikos',
      data: { thread: 1, title: 'Πότε εφαρμόζω Rolle και πότε Μέσης Τιμής;' },
    },
    { kind: 'friend_request', from: 'eleni', data: {} },
    { kind: 'message', from: 'nikos', data: {} },
    { kind: 'invite', from: 'nikos', data: { game: 'battle', code: 'ABC234' } },
  ].map((n, i) => ({ ...n, id: i + 1, to: 'student', read: i < 2, createdAt: at(9 - i) })),
});

const ok = (body?: unknown): Reply => [body === undefined ? 204 : 200, body];
const no = (status: number, message: string): Reply => [status, { statusCode: status, message }];
const bad = (errors: Json): Reply => [
  400,
  { statusCode: 400, message: 'Validation failed', errors },
];
const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ς', 'σ');

export function community(
  c: Community,
  user: Json,
  method: string,
  path: string,
  q: URLSearchParams,
  body: Json,
): Reply {
  const uid = String(user.id);
  const mod = user.role === 'moderator';
  const now = new Date().toISOString();
  const next = (xs: { id: number }[]) => Math.max(0, ...xs.map((x) => x.id)) + 1;
  const mine = c.members.find((m) => m.id === uid);
  const face = (id: string | null): Face | null => {
    const m = c.members.find((x) => x.id === id);
    return m ? { nickname: m.nickname, avatar: m.avatar, staff: m.staff } : null;
  };
  const byNick = (n: string) => c.members.find((m) => norm(m.nickname) === norm(n));
  const notify = (to: string | null, kind: string, data: Json = {}, from: string | null = uid) =>
    to &&
    c.notices.unshift({ id: next(c.notices), to, kind, from, data, read: false, createdAt: now });

  // who may enter
  const young = Date.parse(String(user.birthDate)) > Date.now() - 15 * 365.25 * 864e5;
  const closed =
    user.role === 'parent'
      ? 'role'
      : user.role === 'student' && young
        ? 'age'
        : mine
          ? null
          : 'join';
  const me = () => {
    if (closed) return { state: closed, beta: false };
    const profile: Partial<Member> = { ...c.members.find((m) => m.id === uid) };
    delete profile.id;
    delete profile.staff;
    delete profile.schoolClass;
    return {
      ...{
        state: 'ok',
        student: user.role === 'student',
        mod,
        fresh: false,
        mutedUntil: null,
        profile,
      },
      unread: c.notices.filter((n) => n.to === uid && !n.read).length,
      reports: mod ? c.cases.filter((x) => !x.decision).length : 0,
    };
  };
  if (path === '/me') return ok(me());
  if (path === '/decisions')
    return ok(
      c.cases
        .filter(
          (x) => x.subject === uid && x.reason !== 'appeal' && x.decision && x.decision !== 'keep',
        )
        .map((x) => {
          const a = c.cases.find((y) => y.reason === 'appeal' && y.target === x.target);
          const appeal =
            a && (a.decision === null ? 'open' : a.decision === 'keep' ? 'won' : 'lost');
          return { ...x, appeal: appeal ?? null };
        }),
    );
  if (path === '/appeals') {
    const x = c.cases.find((y) => y.id === body.report)!;
    c.cases.push({
      ...{ ...x, id: next(c.cases), reporter: uid, reason: 'appeal', note: String(body.note) },
      ...{ decision: null, decidedAt: null, createdAt: now },
    });
    return ok({ ok: true });
  }
  if (path === '/profile') {
    if (closed && closed !== 'join') return no(403, closed);
    const nickname = String(body.nickname).trim();
    const fail = (why: string) => bad({ fieldErrors: { nickname: [why] } });
    if (!/^[\p{Script=Greek}a-zA-Z0-9][\p{Script=Greek}a-zA-Z0-9_.-]{2,19}$/u.test(nickname))
      return fail('format');
    if (checkText(nickname, nickname.replace(/[_.\-\d]+/g, ' ')).verdict !== 'ok')
      return fail('text');
    const taken = byNick(nickname);
    if (taken && taken.id !== uid) return fail('taken');
    if (norm(nickname).includes(norm(String(user.name).split(' ')[1] ?? '-')))
      return fail('realName');
    const d = { ...body };
    delete d.acceptRules;
    delete d.betaCode;
    const row = {
      ...member(uid, nickname, 'pi-sun'),
      ...mine,
      ...d,
      nickname,
      staff: user.role !== 'student',
    };
    c.members = [...c.members.filter((m) => m.id !== uid), row as Member];
    return community(c, user, 'GET', '/me', q, {});
  }
  if (closed) return no(403, closed);

  const [, area, rawId, sub, subId] = path.split('/').map(decodeURIComponent);
  const relation = (other: string) => {
    const f = c.friends.find((x) => [x.from, x.to].includes(uid) && [x.from, x.to].includes(other));
    return other === uid
      ? 'me'
      : !f
        ? 'none'
        : f.accepted
          ? 'friends'
          : f.from === uid
            ? 'sent'
            : 'received';
  };
  const unlink = (other: string) =>
    (c.friends = c.friends.filter(
      (x) => !([x.from, x.to].includes(uid) && [x.from, x.to].includes(other)),
    ));

  // questions
  const inGroup = (id: string | null) =>
    !id || c.groups.some((g) => g.id === id && g.members.includes(uid));
  const seen = (p: Stored) =>
    (p.status === 'visible' || (p.status === 'held' && p.author === uid)) &&
    inGroup(p.group) &&
    !c.blocks.some((b) => b.by === uid && b.id === p.author);
  const view = (p: Stored): Post => ({
    ...{ id: p.id, subject: p.subject, chapterId: p.chapterId, exerciseId: p.exerciseId },
    ...{
      title: p.title,
      body: p.body,
      image: null,
      held: p.status === 'held',
      author: face(p.author),
    },
    ...{ mine: p.author === uid, votes: p.votes.length, voted: p.votes.includes(uid) },
    answers: c.posts.filter((x) => x.thread === p.id && x.status === 'visible').length,
    ...{ acceptedId: p.acceptedId, createdAt: p.createdAt },
  });
  const store = (row: Partial<Stored>): Reply => {
    const { verdict, reasons } = checkText(row.title, row.body);
    if (verdict === 'block') return bad({ text: reasons });
    const p = post(next(c.posts), uid, String(row.body), { ...row, createdAt: now });
    p.status = reasons.length ? 'held' : 'visible';
    c.posts.push(p);
    if (reasons.length)
      c.cases.push({
        ...{ id: next(c.cases), kind: 'post', target: String(p.id), subject: uid, reporter: null },
        ...{ reason: reasons.includes('distress') ? 'distress' : reasons[0], note: '' },
        ...{
          quote: `${p.title}\n\n${p.body}`.trim(),
          decision: null,
          decidedAt: null,
          createdAt: now,
        },
      });
    return [201, { id: p.id, held: reasons }];
  };
  if (area === 'images') return [201, { id: crypto.randomUUID() }];
  if (area === 'threads') {
    if (!rawId && method === 'GET') {
      const words = norm(q.get('q') ?? '').split(/\s+/);
      const items = c.posts
        .filter((p) => !p.thread && seen(p) && (q.get('group') ?? null) === p.group)
        .filter((p) => !q.get('subject') || p.subject === q.get('subject'))
        .filter((p) => !q.get('exercise') || p.exerciseId === Number(q.get('exercise')))
        .filter((p) => !q.get('open') || !p.acceptedId)
        .filter((p) => words.every((w) => norm(p.title + p.body).includes(w)))
        .reverse();
      return ok({ items: items.map(view), more: false });
    }
    if (!rawId)
      return store({
        ...{
          title: String(body.title),
          body: String(body.body),
          group: (body.group as string) ?? null,
        },
        subject: (body.subject as string) ?? (body.exercise ? 'math' : null),
        ...{
          exerciseId: (body.exercise as number) ?? null,
          chapterId: (body.chapter as number) ?? null,
        },
      });
    const p = c.posts.find((x) => x.id === Number(rawId) && !x.thread);
    if (!p || !seen(p)) return no(404, 'not found');
    if (sub === 'replies') {
      const r = store({ thread: p.id, group: p.group, body: String(body.body) });
      if (r[0] === 201 && p.author !== uid)
        notify(p.author, 'reply', { thread: p.id, title: p.title });
      return r;
    }
    const g = c.groups.find((x) => x.id === p.group);
    return ok({
      ...view(p),
      ...{ group: g ? { id: g.id, name: g.name } : null, chapter: null },
      exercise: p.exerciseId ? 'Από τη σύνθεση στον τύπο' : null,
      replies: c.posts
        .filter((x) => x.thread === p.id && seen(x))
        .map(view)
        .sort(
          (a, b) =>
            Number(b.id === p.acceptedId) - Number(a.id === p.acceptedId) || b.votes - a.votes,
        ),
    });
  }
  if (area === 'posts') {
    const p = c.posts.find((x) => x.id === Number(rawId));
    if (!p) return no(404, 'not found');
    if (sub === 'vote')
      p.votes = [...p.votes.filter((v) => v !== uid), ...(method === 'PUT' ? [uid] : [])];
    else if (sub === 'accept') {
      const head = c.posts.find((x) => x.id === p.thread)!;
      head.acceptedId = head.acceptedId === p.id ? null : p.id;
      notify(p.author, 'accepted_answer', { thread: head.id, title: head.title });
    } else if (c.posts.some((x) => x.thread === p.id))
      Object.assign(p, { author: null, title: '', body: '' });
    else c.posts = c.posts.filter((x) => x !== p);
    return ok();
  }

  // people
  if (area === 'members') {
    const m = byNick(rawId);
    if (!m) return no(404, 'not found');
    return ok({
      ...face(m.id),
      schoolClass: m.showClass && !m.staff ? m.schoolClass : null,
      subjects: m.showSubjects ? m.subjects : [],
      badges: m.showBadges && !m.staff ? ['first_exercise', 'streak_7'] : [],
      ratings: m.showRating && !m.staff ? [{ subject: 'math', rating: 1064 }] : [],
      relation: relation(m.id),
      blocked: c.blocks.some((b) => b.by === uid && b.id === m.id),
      canBefriend: user.role === 'student' && !m.staff,
    });
  }
  if (area === 'friends') {
    if (!rawId) {
      const pick = (f: (x: Community['friends'][number]) => boolean) =>
        c.friends.filter(f).map((x) => face(x.from === uid ? x.to : x.from));
      return ok({
        friends: pick((x) => x.accepted && [x.from, x.to].includes(uid)),
        received: pick((x) => !x.accepted && x.to === uid),
        sent: pick((x) => !x.accepted && x.from === uid),
      });
    }
    const m = byNick(rawId);
    if (!m) return no(404, 'not found');
    if (method === 'DELETE') return (unlink(m.id), ok());
    const f = c.friends.find((x) => x.from === m.id && x.to === uid);
    if (f) f.accepted = true;
    else if (relation(m.id) === 'none') c.friends.push({ from: uid, to: m.id, accepted: false });
    notify(m.id, f ? 'friend_accepted' : 'friend_request');
    return ok({ relation: relation(m.id) });
  }
  if (area === 'blocks') {
    const m = byNick(rawId)!;
    c.blocks = c.blocks.filter((b) => !(b.by === uid && b.id === m.id));
    if (method === 'PUT') {
      c.blocks.push({ by: uid, id: m.id });
      unlink(m.id);
    }
    return ok();
  }
  if (area === 'messages') {
    if (!rawId)
      return ok(
        c.members
          .filter((m) => relation(m.id) === 'friends')
          .map((m) => ({
            ...face(m.id),
            unread: c.messages.filter((x) => x.from === m.id && x.to === uid && !x.read).length,
          })),
      );
    const m = byNick(rawId);
    if (!m) return no(404, 'not found');
    if (m.staff || user.role !== 'student') return no(403, 'students');
    if (relation(m.id) !== 'friends') return no(403, 'friends');
    if (method === 'POST') {
      const { reasons } = checkText(String(body.body));
      const refused = reasons.filter((r) => r !== 'distress');
      if (refused.length) return bad({ text: refused });
      const id = next(c.messages);
      c.messages.push({
        ...{ id, from: uid, to: m.id, body: String(body.body) },
        read: false,
        createdAt: now,
      });
      return [201, { id, distress: reasons.includes('distress') }];
    }
    c.notices.forEach((n) => (n.read ||= n.to === uid && n.kind === 'message' && n.from === m.id));
    return ok(
      c.messages
        .filter((x) => [x.from, x.to].includes(uid) && [x.from, x.to].includes(m.id))
        .filter((x) => x.id > Number(q.get('after')))
        .map((x) => {
          if (x.to === uid) x.read = true;
          return { id: x.id, mine: x.from === uid, body: x.body, createdAt: x.createdAt };
        }),
    );
  }

  // groups
  if (area === 'groups') {
    const summary = (g: Community['groups'][number]) => ({
      id: g.id,
      name: g.name,
      members: g.members.length,
    });
    if (!rawId && method === 'GET')
      return ok(c.groups.filter((g) => g.members.includes(uid)).map(summary));
    if (!rawId) {
      const { reasons } = checkText(String(body.name));
      if (reasons.length) return bad({ text: reasons });
      const id = `g${c.groups.length + 1}`;
      c.groups.push({
        ...{ id, name: String(body.name), code: `NEW2345${c.groups.length}` },
        owner: uid,
        members: [uid],
      });
      return [201, { id }];
    }
    if (rawId === 'join') {
      const g = c.groups.find((x) => x.code === String(body.code).toUpperCase());
      if (!g) return no(404, 'not found');
      g.members = [...new Set([...g.members, uid])];
      return ok({ id: g.id });
    }
    const g = c.groups.find((x) => x.id === rawId && x.members.includes(uid));
    if (!g) return no(404, 'not found');
    if (method === 'DELETE') {
      const gone = sub === 'me' ? uid : byNick(subId)?.id;
      g.members = g.members.filter((m) => m !== gone);
      if (g.owner === gone) g.owner = g.members[0];
      if (!g.members.length) c.groups = c.groups.filter((x) => x !== g);
      return ok();
    }
    return ok({
      ...{ id: g.id, name: g.name, code: g.code, owner: g.owner === uid },
      members: g.members.map((m) => ({ ...face(m), owner: m === g.owner, me: m === uid })),
    });
  }

  if (area === 'invites') return ok({ sent: 1 });
  if (area === 'outside') {
    if (method === 'PUT') return ((c.outside[uid] = body), ok());
    const off = { push: [], email: [], quietFrom: 22, quietTo: 8 };
    return ok({ ...off, ...c.outside[uid], key: null });
  }
  if (area === 'notifications') {
    if (method === 'POST') return (c.notices.forEach((n) => (n.read ||= n.to === uid)), ok());
    return ok(
      c.notices
        .filter((n) => n.to === uid)
        .sort((a, b) => b.id - a.id)
        .map((n) => ({ ...n, from: face(n.from)?.nickname ?? null })),
    );
  }
  if (area === 'reports') {
    const p = body.kind === 'post' ? c.posts.find((x) => x.id === Number(body.target)) : undefined;
    const m =
      body.kind === 'message' ? c.messages.find((x) => x.id === Number(body.target)) : undefined;
    const who = body.kind === 'profile' ? byNick(String(body.target)) : undefined;
    c.cases.push({
      ...{ id: next(c.cases), kind: String(body.kind), target: String(body.target), reporter: uid },
      ...{ subject: p?.author ?? m?.from ?? who?.id ?? null, reason: String(body.reason) },
      note: String(body.note ?? ''),
      quote: p ? `${p.title}\n\n${p.body}`.trim() : (m?.body ?? who?.nickname ?? ''),
      ...{ decision: null, decidedAt: null, createdAt: now },
    });
    return ok({ ok: true });
  }

  // moderators
  if (area === 'moderation') {
    if (!mod) return no(403, 'moderators');
    const strikes = (id: string | null) =>
      c.cases.filter((x) => x.subject === id && x.decision === 'strike').length;
    if (!rawId) {
      const open = c.cases.filter((x) => !x.decision);
      return ok(
        open
          .filter((x) => open.find((y) => y.kind === x.kind && y.target === x.target) === x)
          .map((x) => ({
            ...{ id: x.id, kind: x.kind, quote: x.quote, image: null, createdAt: x.createdAt },
            hidden: c.posts.find((p) => String(p.id) === x.target)?.status !== 'visible',
            thread: x.kind === 'post' ? Number(x.target) : null,
            ...{ author: face(x.subject), strikes: strikes(x.subject) },
            reports: open
              .filter((y) => y.kind === x.kind && y.target === x.target)
              .map((y) => ({ reason: y.reason, note: y.note, byFilter: !y.reporter })),
          })),
      );
    }
    if (rawId === 'log')
      return ok(
        c.cases
          .filter((x) => x.decision)
          .map((x) => ({
            ...{ id: x.id, action: x.decision, target: x.kind, createdAt: x.decidedAt },
            ...{ actor: 'Συντονιστής', member: face(x.subject)?.nickname ?? null },
          })),
      );
    if (rawId === 'sanctions') return ok();
    const x = c.cases.find((y) => y.id === Number(rawId));
    if (!x || x.decision) return no(409, 'decided');
    const decision = String(body.decision);
    for (const y of c.cases)
      if (y.kind === x.kind && y.target === x.target && !y.decision)
        Object.assign(y, { decision, decidedAt: now });
    const p = x.kind === 'post' && c.posts.find((y) => String(y.id) === x.target);
    if (p) p.status = decision === 'keep' ? 'visible' : 'removed';
    const kind = decision === 'keep' ? 'approved' : decision === 'remove' ? 'removed' : decision;
    notify(x.subject, kind, { title: x.quote.split('\n')[0] }, null);
    return ok();
  }
  return no(404, 'not found');
}
