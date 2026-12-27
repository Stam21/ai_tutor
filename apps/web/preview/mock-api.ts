// In-browser stand-in for apps/api: answers every /api/* fetch from fixtures.json plus state kept in localStorage.
// Subjects and trees in fixtures.json were recorded from the real API's dev seed. No request leaves the browser.
import {
  answerOf,
  BATTLE_TAG,
  checkLocal,
  inputOf,
  type AnswerPayload,
  type AnswerSpec,
  type BankFile,
  type ExerciseBody,
  type EscapeGame,
} from '@ai-tutor/content-schema';
import { buildRoom, escapeDraft, type EscapeDraft } from '@ai-tutor/content-schema/escape-draft';
import { ESCAPE_DRAFTS } from '@ai-tutor/content-schema/escape-rooms';
import { DEV_BATTLE } from '../../api/src/content/seed-battle';
import type { Played } from '../lib/battle';
import fixtures from './fixtures.json';
import { community, communityStart, type Community } from './mock-community';
import { market, marketDesk, marketStart, type Market } from './mock-market';
import { sameFormula } from './latex';

type Json = Record<string, unknown>;
type Version = {
  id: number;
  exerciseId: number;
  version: number;
  body: { blocks: ExerciseBody['blocks']; answers: Record<string, AnswerSpec> };
  solution: { steps: { markdown: string }[]; hint?: string };
  publishedAt: string | null;
  createdBy: string;
};
type Exercise = {
  id: number;
  slug: string;
  title: string;
  subject: string;
  difficulty: number;
  source: string | null;
  tags: string[];
  license: string | null;
  year: number | null;
  status: string;
  currentVersionId: number | null;
  updatedAt: string;
  versions: Version[];
  section?: number;
};
type Plan = { plan: 'free' | 'premium'; validUntil: string | null; cancelAtPeriodEnd: boolean };
type Attempt = { id: number; key: string; versionId: number; answer: AnswerPayload; steps: number };
type State = {
  persona: string;
  user: Json | null;
  bookmarks: number[];
  mistakes: number[];
  solved: number[];
  notes: Record<string, string>;
  attempts: Attempt[];
  plans: Record<string, Plan>;
  comments: { id: number; versionId: number; authorId: string; text: string; createdAt: string }[];
  exercises: Exercise[];
  matches: Match[];
  rooms: EscapeRow[];
  runs: Json[];
  community: Community;
  market: Market;
};
type EscapeRow = {
  id: string;
  draft: EscapeDraft;
  live: EscapeDraft | null;
  status: string;
  editedBy: string;
  updatedAt: string;
};
type Match = {
  id: number;
  kind: 'ranked' | 'friend' | 'bot';
  scores: number[];
  delta: number | null;
  startedAt: string;
  questions: number[];
  answers: Played[][];
};

const student = {
  id: 'student',
  name: 'Μαρία Δοκιμαστική',
  email: 'student@example.com',
  emailVerified: true,
  birthDate: '2008-01-01T00:00:00.000Z',
  parentEmail: null,
  schoolType: 'GEL',
  schoolClass: 'C',
  orientationGroup: 'sciences',
  role: 'student',
  consentStatus: 'not_required',
};
const yearsAgo = (n: number) => new Date(Date.now() - n * 366 * 864e5).toISOString();
export const PERSONAS: Record<string, { label: string; user: Json | null }> = {
  guest: { label: 'Guest (signed out)', user: null },
  student: { label: 'Student, free', user: student },
  limit: { label: 'Student, daily limit reached', user: { ...student, id: 'limit' } },
  premium: { label: 'Student, premium', user: { ...student, id: 'premium' } },
  minor: {
    label: 'Student aged 13, consent pending',
    user: { ...student, id: 'minor', birthDate: yearsAgo(13), consentStatus: 'pending' },
  },
  profile: {
    label: 'New Google user, profile incomplete',
    user: { ...student, id: 'profile', birthDate: null, consentStatus: 'needs_profile' },
  },
  parent: {
    label: 'Parent with two children',
    user: { ...student, id: 'parent', name: 'Γονέας Δοκιμαστικός', role: 'parent' },
  },
  author: {
    label: 'CMS author',
    user: { ...student, id: 'dev-author', name: 'Συντάκτης Δοκιμαστικός', role: 'author' },
  },
  moderator: {
    label: 'Community moderator',
    user: { ...student, id: 'moderator', name: 'Συντονιστής Δοκιμαστικός', role: 'moderator' },
  },
  teacher: {
    label: 'Teacher who sells in the marketplace',
    user: { ...student, id: 'dev-teacher', name: 'Άννα Δοκιμαστική', role: 'parent' },
  },
  admin: {
    label: 'Administrator',
    user: { ...student, id: 'admin', name: 'Διαχειριστής Δοκιμαστικός', role: 'admin' },
  },
  reviewer: {
    label: 'CMS reviewer',
    user: { ...student, id: 'dev-reviewer', name: 'Ελεγκτής Δοκιμαστικός', role: 'author' },
  },
};
const CHILDREN = [
  { id: 'child-anna', name: 'Άννα' },
  { id: 'child-nikos', name: 'Νίκος' },
];

const FREE: Plan = { plan: 'free', validUntil: null, cancelAtPeriodEnd: false };
const premium = (): Plan => ({
  plan: 'premium',
  validUntil: new Date(Date.now() + 20 * 864e5).toISOString(),
  cancelAtPeriodEnd: false,
});
const SOURCES = ['Πανελλαδικές', 'Τράπεζα Θεμάτων', 'original'];
const sections = fixtures.trees.flatMap((t) =>
  t.books.flatMap((b) =>
    b.chapters.flatMap((c) => c.sections.map((s) => ({ ...s, chapter: c.id, subject: t.slug }))),
  ),
);
const mathSections = sections.filter((s) => s.subject === 'math');

// The exercise bank itself (apps/api/seed/bank), shown as if a teacher had already approved it.
const bankFiles = import.meta.glob<BankFile>('../../api/seed/bank/*/ch*/*.json', {
  eager: true,
  import: 'default',
});
const slugs = ['math', ...fixtures.trees.map((t) => t.slug).filter((s) => s !== 'math')]; // maths keeps ids 1-31
const seedExercises = (): Exercise[] =>
  Object.entries(bankFiles)
    .map(([file, f]) => ({ ...f, subject: file.split('/bank/')[1].split('/')[0] }))
    .sort(
      (a, b) =>
        slugs.indexOf(a.subject) - slugs.indexOf(b.subject) ||
        a.section.localeCompare(b.section, 'en', { numeric: true }),
    )
    .flatMap((f) => f.exercises.map((x) => ({ ...x, at: f.section, subject: f.subject })))
    .map((x, i) => ({
      id: i + 1,
      slug: x.slug,
      title: x.title,
      subject: x.subject,
      difficulty: x.difficulty,
      source: 'original',
      tags: [
        `thema-${x.level.toLowerCase()}`,
        `bank-${x.subject}-ch${x.at.split('.')[0]}`,
        `par-${x.at}`,
      ],
      license: 'original',
      year: null,
      status: 'published',
      currentVersionId: i + 1,
      updatedAt: '2026-12-26T00:00:00.000Z',
      versions: [
        {
          id: i + 1,
          exerciseId: i + 1,
          version: 1,
          body: x.body,
          solution: x.solution,
          publishedAt: '2026-12-26T00:00:00.000Z',
          createdBy: 'dev-author',
        },
      ],
      section: sections.find((s) => s.subject === x.subject && s.title.startsWith(`${x.at} `))?.id,
    }));

// The API's own dev battle questions. Like there, the Λυσάρι lists leave them out.
export const battleExercises = DEV_BATTLE.map(
  ([chapter, difficulty, prompt, spec, solution], i) => {
    const id = 1001 + i;
    const version: Version = {
      id,
      exerciseId: id,
      version: 1,
      body: {
        blocks: [{ type: 'part', label: 'α', prompt, answerRef: 'a' }],
        answers: { a: spec },
      },
      solution: { steps: [{ markdown: solution }] },
      publishedAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'seed',
    };
    return {
      id,
      slug: `battle-${i}`,
      title: `Ερώτηση μονομαχίας ${i + 1}`,
      subject: 'math',
      difficulty,
      source: null,
      tags: [BATTLE_TAG],
      license: null,
      year: null,
      status: 'published',
      currentVersionId: id,
      updatedAt: '2026-01-01T00:00:00.000Z',
      versions: [version],
      chapter,
    };
  },
);

const KEY = 'preview-state-8'; // new name whenever State or the exercises change
const initial = (p: string): State => ({
  persona: p,
  user: PERSONAS[p].user,
  bookmarks: [1, 5],
  mistakes: [4],
  solved: [2],
  notes: {},
  attempts: [],
  plans: { premium: premium(), 'child-nikos': premium() },
  comments: [],
  exercises: [...seedExercises(), ...battleExercises],
  matches: [],
  rooms: ESCAPE_DRAFTS.map(({ id, draft }) => ({
    ...{ id, draft, live: draft, status: 'published', editedBy: 'escape-seed' },
    updatedAt: '2026-12-26T10:00:00.000Z',
  })),
  runs: [],
  community: communityStart(),
  market: marketStart(seedExercises()),
});
const load = (): State => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (s.persona in PERSONAS && Array.isArray(s.exercises)) return s;
  } catch {
    // nothing saved yet, or not ours
  }
  return initial('guest');
};
const state = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

export const persona = () => state.persona;
export const setPersona = (p: string) => {
  Object.assign(state, { persona: p, user: PERSONAS[p].user });
  save();
};
export const reset = () => {
  Object.assign(state, initial(state.persona));
  save();
};

const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ς', 'σ').trim();
/** Same outcomes as apps/api/src/practice/check.ts. */
export const grade = (spec: AnswerSpec, a: AnswerPayload): boolean | null =>
  spec.kind === 'expression'
    ? a.type === 'math' && sameFormula(a.latex, spec.expected)
    : checkLocal(spec, a);

const published = (x: Exercise) => x.currentVersionId !== null && x.status !== 'archived';
const live = (x: Exercise) => x.versions.find((v) => v.id === x.currentVersionId)!;
const card = ({ id, slug, title, subject, difficulty, source, tags }: Exercise) => ({
  id,
  slug,
  title,
  subject,
  difficulty,
  source,
  tags,
});

type Reply = [status: number, body?: unknown];
const fail = (status: number, code = ''): Reply => [status, { statusCode: status, code }];

function filtered(q: URLSearchParams) {
  const n = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined);
  const chapter = n('chapter');
  const set = q.get('set');
  const source = set === 'past_papers_by_chapter' ? SOURCES[0] : set ? null : q.get('source');
  return state.exercises.filter(
    (x) =>
      published(x) &&
      !x.tags.includes(BATTLE_TAG) &&
      (!q.get('subject') || x.subject === q.get('subject')) &&
      (!n('difficulty') || x.difficulty === n('difficulty')) &&
      (!n('year') || x.year === n('year')) &&
      (!source || x.source === source) &&
      (!n('section') || x.section === n('section')) &&
      (!chapter || sections.some((s) => s.chapter === chapter && s.id === x.section)) &&
      (q.get('unsolved') !== 'true' || !state.solved.includes(x.id)),
  );
}

function content(path: string, q: URLSearchParams): Reply | undefined {
  if (path === '/subjects') return [200, fixtures.subjects];
  const tree = /^\/subjects\/(\d+)\/tree$/.exec(path);
  if (tree) {
    const t = fixtures.trees.find((x) => x.id === Number(tree[1]));
    return t ? [200, t] : fail(404);
  }
  if (path === '/exercises') {
    const limit = Number(q.get('limit') ?? 20);
    const offset = Number(q.get('offset') ?? 0);
    const all = filtered(q);
    return [
      200,
      { items: all.slice(offset, offset + limit).map(card), total: all.length, limit, offset },
    ];
  }
  if (path === '/search') {
    const term = norm(q.get('q') ?? '');
    const hit = (x: Exercise) => norm(x.title + JSON.stringify(live(x).body.blocks)).includes(term);
    return [200, { items: filtered(q).filter(hit).slice(0, 20).map(card) }];
  }
  const one = /^\/exercises\/(\d+)$/.exec(path);
  if (one) {
    const x = state.exercises.find((e) => e.id === Number(one[1]) && published(e));
    if (!x) return fail(404);
    const v = live(x);
    const inputs = Object.fromEntries(
      Object.entries(v.body.answers).map(([k, a]) => [k, inputOf(a)]),
    );
    return [
      200,
      {
        ...card(x),
        license: x.license,
        exerciseVersionId: v.id,
        version: v.version,
        inputs,
        blocks: v.body.blocks,
      },
    ];
  }
}

function auth(path: string, body: Json): Reply {
  if (path === '/get-session')
    return [200, state.user && { user: state.user, session: { id: 's', userId: state.user.id } }];
  if (path === '/sign-out') {
    setPersona('guest');
    return [200, { success: true }];
  }
  if (path === '/sign-in/email') {
    // Any password works; parent@… and author@… pick those roles.
    const p = String(body.email).split('@')[0];
    setPersona(p !== 'guest' && p in PERSONAS ? p : 'student');
    return [200, { redirect: false, token: 't', user: state.user }];
  }
  if (path === '/sign-up/email') {
    const parent = body.accountType === 'parent';
    setPersona(parent ? 'parent' : 'student');
    const under15 =
      !parent && new Date(String(body.birthDate)).getTime() > Date.parse(yearsAgo(15));
    const { name, email, birthDate, schoolType, schoolClass, orientationGroup } = body;
    state.user = {
      ...state.user,
      name,
      email,
      ...(parent ? {} : { birthDate, schoolType, schoolClass, orientationGroup }),
      consentStatus: under15 ? 'pending' : 'not_required',
    };
    return [200, { token: 't', user: state.user }];
  }
  if (path === '/reset-password' && body.token === 'expired')
    return [400, { code: 'INVALID_TOKEN' }];
  if (['/request-password-reset', '/reset-password', '/send-verification-email'].includes(path))
    return [200, { status: true }];
  if (path === '/sign-in/social') {
    setPersona('profile');
    return [200, { redirect: true, url: `${import.meta.env.BASE_URL}sinexeia-profilou` }];
  }
  return fail(404);
}

function practice(method: string, path: string, body: Json): Reply {
  const [, kind, rawId] = path.split('/');
  const id = Number(rawId ?? body.exerciseId);
  const drop = (l: number[], x: number) => l.filter((y) => y !== x);
  const limited = state.persona === 'limit';
  switch (kind) {
    case 'sessions':
      return [201, { id: 1 }];
    case 'solved':
      return [200, { exerciseIds: state.solved }];
    case 'mistakes':
      return [200, { exerciseIds: state.mistakes }];
    case 'bookmarks':
      if (method === 'GET') return [200, { exerciseIds: state.bookmarks }];
      state.bookmarks = drop(state.bookmarks, id);
      if (method === 'POST') state.bookmarks.unshift(id);
      return [204];
    case 'notes':
      if (method === 'PUT') state.notes[id] = String(body.body);
      return id in state.notes ? [200, { body: state.notes[id] }] : fail(404);
    case 'check': {
      if (limited) return fail(402, 'FREE_LIMIT_CHECKS');
      const x = state.exercises.find((e) => e.id === id && published(e));
      if (!x) return fail(404);
      const specs = live(x).body.answers;
      const answers = Object.entries(body.answers as Record<string, AnswerPayload>);
      if (answers.some(([k]) => !(k in specs))) return fail(400);
      const results = Object.fromEntries(answers.map(([k, a]) => [k, grade(specs[k], a)]));
      const got = Object.values(results);
      const all = got.length === Object.keys(specs).length && got.every((r) => r === true);
      if (all) state.solved = [...drop(state.solved, id), id];
      if (all || got.includes(false)) state.mistakes = drop(state.mistakes, id);
      if (got.includes(false)) state.mistakes.unshift(id);
      return [200, { results }];
    }
    case 'attempts': {
      const old = state.attempts.find((a) => a.key === body.idempotencyKey);
      const x = state.exercises.find((e) =>
        e.versions.some((v) => v.id === body.exerciseVersionId),
      );
      if (x && body.selfAssessment === 'Σωστό') {
        // a written answer the student marked as right, and nothing else wrong
        const sent = (body.answers ?? { a: body.answer }) as Record<string, AnswerPayload>;
        const right = Object.entries(live(x).body.answers).every(
          ([k, s]) => sent[k] && grade(s, sent[k]) !== false,
        );
        if (right) state.solved = [...drop(state.solved, x.id), x.id];
      }
      if (old) return [201, { id: old.id }];
      const attempt: Attempt = {
        id: state.attempts.length + 1,
        key: String(body.idempotencyKey),
        versionId: Number(body.exerciseVersionId),
        answer: body.answer as AnswerPayload,
        steps: 0,
      };
      state.attempts.push(attempt);
      return [201, { id: attempt.id }];
    }
    case 'reveal': {
      const a = state.attempts.find((t) => t.id === body.attemptId);
      const v = state.exercises.flatMap((x) => x.versions).find((x) => x.id === a?.versionId);
      if (!a || !v) return fail(403);
      const { steps, hint } = v.solution;
      if (body.level === 'hint') return hint ? [200, { markdown: hint }] : fail(404);
      if (body.level === 'next_step') {
        if (a.steps >= steps.length) return fail(409);
        return [
          200,
          { step: ++a.steps, total: steps.length, markdown: steps[a.steps - 1].markdown },
        ];
      }
      if (limited) return fail(402, 'FREE_LIMIT_FULL_SOLUTIONS');
      const free = Object.values(v.body.answers).find((s) => s.kind === 'free_text');
      return [
        200,
        a.answer.type === 'free_text' && free?.kind === 'free_text'
          ? { steps, modelAnswer: free.modelAnswer, rubric: free.rubric }
          : { steps },
      ];
    }
  }
  return fail(404);
}

// Fixed texts: the preview never talks to an AI.
const SAMPLE = {
  step: "Κείμενο για δοκιμή: εδώ γράφει η τεχνητή νοημοσύνη.\n\nΤο βήμα στηρίζεται στον κανόνα της αλυσίδας: $(f \\circ g)'(x) = f'(g(x)) \\cdot g'(x)$. Παραγωγίζεις πρώτα την έξω συνάρτηση και μετά πολλαπλασιάζεις με την παράγωγο της μέσα.",
  mistake:
    'Κείμενο για δοκιμή: εδώ γράφει η τεχνητή νοημοσύνη.\n\nΜάλλον χάθηκε ένα πρόσημο όταν άνοιξες την παρένθεση. Ξαναδές το $-(x - 2)$ και αντικατάστησε πάλι.',
  feedback:
    'Κείμενο για δοκιμή: εδώ γράφει η τεχνητή νοημοσύνη.\n\nΑναφέρεις σωστά την ιδιότητα, αλλά δεν εξηγείς γιατί ισχύει εδώ. Πρόσθεσε τον ορισμό που χρησιμοποιείς.',
};
function tutor(body: Json): Reply {
  if (state.persona === 'limit') return fail(402, 'FREE_LIMIT');
  const kind = body.kind as keyof typeof SAMPLE;
  return [200, { id: 1, text: SAMPLE[kind], helpful: null, distress: false }];
}

function suggestions(): Reply {
  if (state.persona !== 'student') return [200, {}];
  const math = fixtures.trees.find((t) => t.slug === 'math')!;
  const { id, title } = math.books[0].chapters[1];
  return [
    200,
    {
      battle: { slug: 'math', subject: math.name, chapter: { id, title } },
      room: { id: 'analysi', title: ESCAPE_DRAFTS[0].draft.title },
    },
  ];
}

function numbers(q: URLSearchParams): Reply {
  const days = Number(q.get('days') ?? 90);
  const of = (x: number) => Math.round((x * days) / 90);
  const month = (ago: number) => {
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth() - ago, 15)).toISOString().slice(0, 7);
  };
  const students = [0, 0, 38, 61, 97, 142, 171, 120, 64, 188, 263, 311];
  return [
    200,
    {
      days,
      funnel: {
        ...{ joined: of(420), ready: of(388), tried: of(301), returned: of(196), regular: of(88) },
        ...{ paid: of(19), of1: of(415), kept1: of(203), of7: of(377), kept7: of(141) },
        ...{ of30: of(268), kept30: of(71) },
      },
      features: [
        { feature: 'practice', students: of(290) },
        { feature: 'battles', students: of(167) },
        { feature: 'escape', students: of(74) },
        { feature: 'community', students: of(52) },
        { feature: 'explanations', students: of(41) },
        { feature: 'market', students: of(12) },
      ],
      ...{ active: of(312), subscribers: 34 },
      money: { sales: of(12), cents: of(13_800), feeCents: of(2760), refunds: 1 },
      months: students.map((n, i) => ({
        ...{ month: month(11 - i), students: n, exercises: n * 23 },
        cents: i < 8 ? 0 : (i - 7) * 2300,
      })),
      test: {
        withIt: { students: 158, mean: 27.4 },
        without: { students: 154, mean: 24.1 },
        sure: false,
      },
    },
  ];
}

function progress(path: string, q: URLSearchParams): Reply {
  const uid = state.user!.id;
  if (path === '/me') return [200, { xp: 340, level: 3, streak: 4, badges: ['first_exercise'] }];
  if (path === '/leaderboard') {
    const top = Array.from({ length: 50 }, (_, i) => ({
      rank: i + 1,
      label: `Μαθητής #${(0xa1b2c3d4 + i * 7919).toString(16)}`,
      xp: 900 - i * 12,
      me: false,
    }));
    return [200, { top, me: { rank: 55, label: `Μαθητής #${uid}`, xp: 120, me: true } }];
  }
  // without a subject, /next uses the one practised last: maths, as in the student's other numbers
  const subject =
    path === '/next' && !q.has('subject') && state.persona === 'student'
      ? fixtures.trees.find((t) => t.slug === 'math')
      : fixtures.trees.find((t) => t.id === Number(q.get('subject')));
  if (!subject) return fail(404);
  const math = subject.slug === 'math'; // other subjects show the empty state
  if (path === '/plan') {
    const until = q.get('until');
    const last = until ?? '2027-05-28';
    const now = new Date();
    const monday = Date.now() - ((now.getUTCDay() + 6) % 7) * 864e5;
    const day = (t: number) => new Date(t).toISOString().slice(0, 10);
    const daysLeft = Math.ceil((Date.parse(last) - Date.now()) / 864e5);
    if (!(daysLeft > 0 && daysLeft < 732)) return fail(400);
    const sections = subject.books
      .flatMap((b) => b.chapters)
      .flatMap((c, i) =>
        c.sections.map((s, k) => ({
          ...{ id: s.id, title: s.title, chapterId: c.id, chapter: c.title },
          mastery: math && i === 0 && k < 3 ? 0.35 + k / 5 : null,
          goal: 3 + ((i + k) % 4),
        })),
      );
    const weeks = Math.max(1, Math.min(sections.length, Math.floor(daysLeft / 9)));
    const plan = Array.from({ length: weeks }, (_, w) => ({
      from: day(monday + w * 7 * 864e5),
      sections: sections.filter((_, i) => Math.floor((i / sections.length) * weeks) === w),
    }));
    const revision = day(monday + weeks * 7 * 864e5);
    return [
      200,
      {
        ...{ until: last, estimated: !until, daysLeft, done: math ? 2 : 0, weeks: plan },
        revisionFrom: revision < last ? revision : null,
      },
    ];
  }
  if (path === '/dashboard') {
    const mastery = [0.82, 0.55, 0.31, null];
    const chapters = subject.books
      .flatMap((b) => b.chapters)
      .map((c, i) => ({
        id: c.id,
        title: c.title,
        mastery: math ? (mastery[i] ?? null) : null,
        attempts: math && mastery[i] ? 20 - i * 6 : 0,
      }));
    const weakest = math
      ? mathSections.slice(-3).map((s, i) => ({
          objectiveId: s.id,
          description: s.title,
          explanation: `${i + 1}/6 σωστές`,
          section: s.title.split(' ')[0],
        }))
      : [];
    return [
      200,
      {
        subjectId: subject.id,
        chapters,
        weakest,
        timeStudiedMs: math ? 135 * 60_000 : 0,
        streakDays: 4,
        readiness: { score: math ? 56 : 0, estimate: true },
      },
    ];
  }
  if (path === '/next') {
    const pool = filtered(new URLSearchParams({ subject: subject.slug }));
    const x = pool.find((e) => e.id > Number(q.get('exclude') ?? 0)) ?? pool[0];
    return x ? [200, { reason: 'review', subject: subject.slug, exercise: card(x) }] : fail(404);
  }
  return fail(404);
}

/** Called by the fake battle room (colyseus.ts) when a battle ends. The player is always on side 0. */
export function storeMatch(kind: Match['kind'], questions: number[], answers: Played[][]) {
  const scores = answers.map((a) => a.reduce((s, x) => s + x.points, 0));
  const delta = kind === 'bot' ? null : 24 * Math.sign(scores[0] - scores[1]);
  const id = state.matches.length + 1;
  state.matches.unshift({
    ...{ id, kind, scores, delta, questions, answers },
    startedAt: new Date().toISOString(),
  });
  save();
  return { matchId: id, scores, deltas: [delta, delta && -delta] };
}

/** For the fake escape room (colyseus.ts): the room as it is played, and what to remember of a run. */
export const escapeContent = (id = ESCAPE_DRAFTS[0].id) =>
  buildRoom(id, state.rooms.find((r) => r.id === id)!.live!);
/** Community members may write free text to their team. */
export const mayChat = () => state.community.members.some((m) => m.id === state.user?.id);
export function storeRun(r: ReturnType<EscapeGame['result']>, me: string) {
  state.runs.unshift({
    ...{ id: crypto.randomUUID(), title: escapeContent(r.room).title, won: r.won, ms: r.ms },
    team: r.players.length,
    solved: r.players.find((p) => p.id === me)!.solved.length,
    finishedAt: new Date().toISOString(),
  });
  save();
}
const playable = (r: EscapeRow) => !!r.live && r.status !== 'archived';

function cmsRooms(method: string, path: string, body: Json): Reply {
  const now = new Date().toISOString();
  const me = String(state.user!.id);
  const [, id, action] = path.split('/');
  if (!id && method === 'GET')
    return [
      200,
      state.rooms.map((r) => ({
        ...{ id: r.id, status: r.status, updatedAt: r.updatedAt, playable: playable(r) },
        ...{ title: r.draft.title, subjects: r.draft.subjects },
      })),
    ];
  const old = state.rooms.find((r) => r.id === id);
  if (id && !old) return fail(404);
  if (method === 'GET') return [200, old];
  const problems = (d: unknown): Reply | null => {
    const p = escapeDraft.safeParse(d);
    return p.success ? null : [400, { errors: p.error.issues }];
  };
  if (action === 'transition') {
    const to = String(body.to);
    if (!TRANSITIONS[old!.status]?.includes(to)) return fail(409);
    const bad = to === 'review' || to === 'published' ? problems(old!.draft) : null;
    if (bad) return bad;
    if (to === 'published' && old!.editedBy === me) return fail(403);
    if (to === 'published') old!.live = old!.draft;
    return [200, Object.assign(old!, { status: to, updatedAt: now })];
  }
  if (!body.title) return [400, { errors: [{ path: ['title'], message: '' }] }];
  const set = { draft: body as EscapeDraft, status: 'draft', editedBy: me, updatedAt: now };
  if (old) return [200, Object.assign(old, set)];
  const row = { id: crypto.randomUUID().slice(0, 8), live: null, ...set };
  state.rooms.unshift(row);
  return [201, row];
}

const OPPONENT = 'Μαθητής #a1b2c3d4';
export const battleRating = () => 1500 + state.matches.reduce((s, m) => s + (m.delta ?? 0), 0);
function games(path: string, q: URLSearchParams): Reply {
  if (path === '/options') {
    const { books } = fixtures.trees.find((t) => t.slug === 'math')!;
    const chapters = books.flatMap((b) => b.chapters).slice(0, 2);
    return [
      200,
      [
        {
          slug: 'math',
          name: 'Μαθηματικά',
          chapters: chapters.map(({ id, title }) => ({ id, title })),
        },
      ],
    ];
  }
  if (path === '/escape/rooms')
    return [
      200,
      state.rooms.filter(playable).map(({ id, live }) => ({
        ...{ id, title: live!.title, subjects: live!.subjects, story: live!.story },
      })),
    ];
  if (!state.user) return fail(401);
  if (state.user.role === 'parent') return fail(403);
  if (path === '/escape/me') return [200, state.runs.slice(0, 10)];
  if (path === '/token') return [200, { token: 'preview', url: 'preview' }];
  const summary = (m: Match) => ({
    ...{ id: m.id, kind: m.kind, scores: m.scores, delta: m.delta, startedAt: m.startedAt },
    ...{ status: 'finished', subject: 'math', unrated: m.kind === 'bot' },
    opponent: m.kind === 'bot' ? null : OPPONENT,
    result: ['loss', 'draw', 'win'][Math.sign(m.scores[0] - m.scores[1]) + 1],
  });
  const rated = state.matches.filter((m) => m.delta !== null);
  if (path === '/me')
    return [
      200,
      {
        ratings: rated.length
          ? [{ subject: 'math', rating: battleRating(), games: rated.length }]
          : [],
        recent: state.matches.slice(0, 10).map(summary),
      },
    ];
  if (path === '/leaderboard') {
    const month = (back: number) => {
      const d = new Date();
      return new Date(Date.UTC(d.getFullYear(), d.getMonth() - back, 1)).toISOString().slice(0, 7);
    };
    const season = q.get('season') ?? month(0);
    const others = Array.from({ length: 50 }, (_, i) => ({
      label: `Μαθητής #${(0xa1b2c3d4 + i * 7919).toString(16)}`,
      rating: 1790 - i * 8 - (season === month(0) ? 0 : 5),
      games: 30 - (i % 20),
      wins: 10 - (i % 10),
      me: false,
    }));
    const me = {
      label: 'Μαθητής #0f0f0f0f',
      rating: battleRating(),
      games: rated.length,
      wins: rated.filter((m) => m.delta! > 0).length,
      me: true,
    };
    const all = [...others, ...(rated.length && season === month(0) ? [me] : [])]
      .sort((a, b) => b.rating - a.rating)
      .map((e, i) => ({ rank: i + 1, ...e }));
    return [
      200,
      {
        season,
        seasons: [month(0), month(1)],
        top: all.slice(0, 50),
        me: all.find((e) => e.me) ?? null,
      },
    ];
  }
  const m = state.matches.find((x) => path === `/matches/${x.id}`);
  if (!m) return fail(404);
  return [
    200,
    {
      ...summary(m),
      questions: m.questions.map((id, i) => {
        const { body, solution } = battleExercises.find((x) => x.id === id)!.versions[0];
        return {
          exerciseId: id,
          blocks: body.blocks,
          inputs: { a: inputOf(body.answers.a) },
          correct: answerOf(body.answers.a),
          steps: solution.steps,
          mine: m.answers[0][i],
          theirs: m.answers[1][i],
        };
      }),
    },
  ];
}

function billing(method: string, path: string, q: URLSearchParams, body: Json): Reply {
  const user = state.user!;
  const id = String((method === 'GET' ? q.get('studentId') : body.studentId) ?? user.id);
  if (path === '/plan') return [200, state.plans[id] ?? FREE];
  const adult = user.birthDate && Date.parse(String(user.birthDate)) <= Date.parse(yearsAgo(18));
  if (!adult) return fail(403, path === '/checkout' ? 'MINOR_CANNOT_PAY' : 'MINOR_CANNOT_CANCEL');
  if (path === '/checkout') {
    state.plans[id] = premium(); // stands in for the Stripe page: pays at once and comes back
    return [200, { url: '/syndromi' }];
  }
  if (path === '/cancel' && state.plans[id])
    return [200, (state.plans[id] = { ...state.plans[id], cancelAtPeriodEnd: true })];
  return fail(404);
}

const TRANSITIONS: Record<string, string[]> = {
  draft: ['review', 'archived'],
  review: ['draft', 'published', 'archived'],
  published: ['archived'],
};
function cms(method: string, path: string, q: URLSearchParams, body: Json): Reply {
  const me = String(state.user!.id);
  const now = new Date().toISOString();
  const nextVersion = () =>
    Math.max(...state.exercises.flatMap((x) => x.versions.map((v) => v.id))) + 1;
  const create = (b: Json): Exercise => {
    const id = Math.max(...state.exercises.map((x) => x.id)) + 1;
    const { body: vBody, solution, ...cols } = b;
    const v = {
      id: nextVersion(),
      exerciseId: id,
      version: 1,
      body: vBody,
      solution,
      publishedAt: null,
      createdBy: me,
    };
    const x = {
      ...cols,
      id,
      year: null,
      status: 'draft',
      currentVersionId: null,
      updatedAt: now,
      versions: [v],
    };
    state.exercises.push(x as unknown as Exercise);
    return x as unknown as Exercise;
  };
  if (path === '/media') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#cbd5e1"/></svg>`;
    return [
      201,
      {
        id: crypto.randomUUID(),
        url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
        upload: { url: '/api/cms/upload', headers: {} },
      },
    ];
  }
  if (path === '/upload') return [200, {}];
  if (path === '/import') {
    const x = create({
      ...{ title: 'Εισαγωγή από αρχείο', slug: `import-${Date.now()}`, subject: q.get('subject') },
      ...{ difficulty: Number(q.get('difficulty')) || 1, source: null, tags: [], license: null },
      body: { blocks: [{ type: 'text', markdown: 'Δοκιμαστικό περιεχόμενο.' }], answers: {} },
      solution: { steps: [{ markdown: '' }] },
    });
    return [201, { drafts: [{ id: x.id, title: x.title }] }];
  }
  if (path === '/exercises') {
    if (method === 'POST') return body.title && body.subject ? [201, create(body)] : invalid(body);
    const eq = (k: 'subject' | 'status' | 'difficulty') => (x: Exercise) =>
      !q.get(k) || String(x[k]) === q.get(k);
    const tag = q.get('tag');
    return [
      200,
      state.exercises
        .filter(eq('subject'))
        .filter(eq('status'))
        .filter(eq('difficulty'))
        .filter((x) => !tag || x.tags.includes(tag)),
    ];
  }
  const [, , rawId, action, versionId] = path.split('/');
  const x = state.exercises.find((e) => e.id === Number(rawId));
  if (!x) return fail(404);
  if (action === 'transition') {
    const to = String(body.to);
    if (!TRANSITIONS[x.status]?.includes(to)) return fail(409);
    if (to === 'published') {
      if (x.versions[0].createdBy === me) return fail(403); // authors cannot approve their own version
      x.versions[0].publishedAt ??= now;
      x.currentVersionId = x.versions[0].id;
    }
    Object.assign(x, { status: to, updatedAt: now });
  } else if (action === 'versions') {
    const vid = Number(versionId);
    if (method === 'GET') return [200, state.comments.filter((c) => c.versionId === vid)];
    const c = {
      id: state.comments.length + 1,
      versionId: vid,
      authorId: me,
      text: String(body.text),
      createdAt: now,
    };
    state.comments.push(c);
    return [201, c];
  } else if (method === 'PATCH') {
    if (!body.title || !body.subject) return invalid(body);
    const { body: vBody, solution, ...cols } = body;
    const last = x.versions[0];
    const next = { ...last, body: vBody, solution, createdBy: me } as Version;
    // Published versions never change: an edit starts a new one.
    if (last.publishedAt)
      x.versions.unshift({
        ...next,
        id: nextVersion(),
        version: last.version + 1,
        publishedAt: null,
      });
    else x.versions[0] = next;
    Object.assign(x, cols, { status: 'draft', updatedAt: now });
  }
  return [200, x];
}
const invalid = (b: Json): Reply => [
  400,
  {
    errors: {
      fieldErrors: Object.fromEntries(
        ['title', 'subject'].filter((k) => !b[k]).map((k) => [k, ['Υποχρεωτικό πεδίο']]),
      ),
    },
  },
];

export function handle(method: string, path: string, q: URLSearchParams, body: Json): Reply {
  if (path.startsWith('/auth/')) return auth(path.slice(5), body);
  const open = content(path, q);
  if (open) return open;
  if (path.startsWith('/games/')) return games(path.slice(6), q);
  if (path === '/health') return [200, { status: 'ok' }];
  if (path === '/consent/confirm') return [200, { ok: true }];
  const isStaff = () => state.user?.role === 'author' || state.user?.role === 'admin';
  if (path === '/market-state') return [200, { on: true }];
  if (path === '/tutor/state') return [200, { on: true }];
  if (path.startsWith('/market/'))
    return market(
      ...([state.market, state.user, state.exercises, state.solved] as const),
      ...([method, path.slice('/market'.length), q, body] as const),
    );
  if (!state.user) return fail(401);
  if (path.startsWith('/cms/market') && isStaff())
    return marketDesk(
      ...([state.market, state.user, state.exercises] as const),
      ...([method, path.slice('/cms/market'.length), body] as const),
    );
  if (path.startsWith('/cms/exercises') && state.user.id === 'dev-teacher') {
    const [status, found] = cms(method, path.slice(4), q, body);
    const { own } = state.market;
    if (method === 'GET' && Array.isArray(found))
      return [status, found.filter((x: Exercise) => own.includes(x.id))];
    if (method === 'POST' && path === '/cms/exercises' && status < 300)
      own.push((found as Exercise).id);
    return [status, found];
  }
  if (path.startsWith('/community/'))
    return community(state.community, state.user, method, path.slice('/community'.length), q, body);
  if (path.startsWith('/practice/')) return practice(method, path.slice(9), body);
  if (path === '/tutor/explain') return tutor(body);
  if (path === '/tutor/rate') return [204];
  if (path === '/cms/tutor' && isStaff())
    return [
      200,
      {
        ...{ texts: 214, tokensIn: 268_000, tokensOut: 91_000, yes: 58, no: 17 },
        useless: [{ id: 1, no: 4, exerciseId: state.exercises[0].id, text: SAMPLE.step }],
      },
    ];
  const twin = /^\/cms\/tutor\/variants\/(\d+)$/.exec(path);
  if (twin && isStaff()) {
    const x = state.exercises.find((e) => e.id === Number(twin[1]));
    if (!x) return fail(404);
    const { body: content, solution } = x.versions[0];
    const { subject, difficulty, tags, license } = x;
    return cms('POST', '/exercises', q, {
      ...{ subject, difficulty, tags, license, objectiveIds: [], source: 'original' },
      ...{ title: `${x.title} (παραλλαγή)`, slug: `v${Date.now()}`, body: content, solution },
    });
  }
  if (path === '/progress/invite')
    return state.user.role !== 'student'
      ? fail(403)
      : method === 'POST'
        ? [201, { ok: true }]
        : [200, { code: 'a1b2c3d4e5f6', friends: 3, rewarded: 2, xp: 50, days: 3, max: 10 }];
  if (path === '/progress/suggestions') return suggestions();
  if (path === '/cms/numbers') return state.user.role === 'admin' ? numbers(q) : fail(403);
  if (path.startsWith('/progress/')) return progress(path.slice(9), q);
  if (path.startsWith('/billing/')) return billing(method, path.slice(8), q, body);
  if (path.startsWith('/cms/escape-rooms') && isStaff())
    return cmsRooms(method, path.slice('/cms/escape-rooms'.length), body);
  if (path === '/cms/quality' && isStaff()) {
    const stats = (i: number, over: Json) => ({
      ...{ id: state.exercises[i].id, title: state.exercises[i].title, subject: 'math' },
      ...{ students: 46, solved: 0.58, medianMs: 214_000, helped: 0.31, sameWrong: 0.22 },
      ...{ flags: [], wrongAnswer: '', ...over },
    });
    return [
      200,
      [
        stats(3, { flags: ['key'], solved: 0.17, sameWrong: 0.82, wrongAnswer: '-2' }),
        stats(8, { flags: ['odd'], solved: 0.44 }),
        stats(1, {}),
        stats(5, { solved: 0.71 }),
      ],
    ];
  }
  if (path.startsWith('/cms/')) return isStaff() ? cms(method, path.slice(4), q, body) : fail(403);
  if (path === '/parent-link/children')
    return state.user.role === 'parent' ? [200, CHILDREN] : fail(403);
  if (path.startsWith('/parent-link/')) return [200, { ok: true }];
  const child = /^\/parent\/children\/([^/]+)\/summary$/.exec(path);
  if (child) {
    const i = CHILDREN.findIndex((c) => c.id === child[1]);
    if (state.user.role !== 'parent' || i < 0) return fail(403);
    const weak = {
      objectiveId: 1,
      description: mathSections[3].title,
      explanation: 'Εκτιμώμενη γνώση 35% μετά από 20 προσπάθειες.',
    };
    return [
      200,
      i
        ? { minutesStudied: 0, attempts: 0, accuracy: null, streak: 0, weakObjectives: [] }
        : { minutesStudied: 135, attempts: 20, accuracy: 60, streak: 4, weakObjectives: [weak] },
    ];
  }
  if (path === '/profile/complete') {
    state.user = {
      ...state.user,
      ...body,
      role: body.accountType === 'parent' ? 'parent' : 'student',
      consentStatus: 'not_required',
    };
    return [200, { ok: true }];
  }
  if (path === '/account/delete') {
    Object.assign(state, initial('guest'));
    return [200, { ok: true }];
  }
  return fail(404);
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const req = new Request(input instanceof URL ? input.href : input, init);
  const url = new URL(req.url);
  const at = url.pathname.indexOf('/api/');
  if (url.origin !== location.origin || at < 0) return realFetch(input, init);
  const text = req.headers.get('content-type')?.includes('json') ? await req.text() : '';
  await new Promise((r) => setTimeout(r, 150)); // long enough to see the loading states
  const [status, body] = handle(
    req.method,
    url.pathname.slice(at + 4),
    url.searchParams,
    text ? JSON.parse(text) : {},
  );
  save();
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
};
