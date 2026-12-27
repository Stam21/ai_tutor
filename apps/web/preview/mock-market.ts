// The marketplace of the preview: a small copy of apps/api/src/marketplace on top of the exercise bank. Nothing is paid.
import type { ProductBody } from '../lib/market';

type Json = Record<string, unknown>;
type Reply = [status: number, body?: unknown];
type Ex = { id: number; title: string; subject: string; difficulty: number };
type Product = {
  id: number;
  teacher: number;
  draft: ProductBody;
  live: ProductBody | null;
  status: string;
  note: string | null;
};
type Teacher = {
  id: number;
  userId: string;
  displayName: string;
  bio: string;
  subjects: string[];
  qualifications: string;
  legalName: string;
  afm: string;
  employment: string;
  status: string;
  note: string | null;
  payouts: boolean;
};
type Purchase = {
  id: string;
  productId: number;
  studentId: string;
  buyerId: string;
  status: string;
  paidAt: string;
  amountCents: number;
  receiptMark: string | null;
};
type Review = {
  id: number;
  productId: number;
  userId: string;
  rating: number;
  text: string;
  at: string;
  status: string;
  reported: boolean;
};
export type Market = {
  teachers: Teacher[];
  products: Product[];
  purchases: Purchase[];
  requests: { studentId: string; productId: number }[];
  reviews: Review[];
  own: number[]; // exercises of the teacher persona
};

const KIDS: Record<string, string> = { 'child-anna': 'Άννα', 'child-nikos': 'Νίκος' };
const FEE = 25;
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const fail = (status: number, code = '', errors?: unknown): Reply => [
  status,
  { statusCode: status, code, errors },
];

export function marketStart(exercises: Ex[]): Market {
  const pick = (subject: string, n: number, from = 0) =>
    exercises
      .filter((x) => x.subject === subject && x.difficulty >= 4)
      .slice(from, from + n)
      .map((x) => x.id);
  const teacher = (
    id: number,
    userId: string,
    displayName: string,
    subjects: string[],
    bio: string,
  ) => ({
    ...{ id, userId, displayName, subjects, bio, status: 'approved', note: null, payouts: true },
    qualifications: 'Πτυχίο και μεταπτυχιακό στο αντικείμενο, δέκα χρόνια σε τμήματα Γ΄ Λυκείου.',
    ...{ legalName: displayName, afm: '090000045', employment: 'freelance' },
  });
  const body = (
    kind: ProductBody['kind'],
    subject: string,
    title: string,
    priceCents: number,
    description: string,
    sections: ProductBody['sections'],
  ): ProductBody => ({ kind, subject, title, priceCents, description, sections, free: 2 });
  const bodies: [teacher: number, ProductBody][] = [
    [
      1,
      body(
        'pack',
        'math',
        'Παράγωγοι και ολοκληρώματα σε βάθος',
        900,
        'Οκτώ ασκήσεις για όσους έχουν τελειώσει τη θεωρία και θέλουν θέματα επιπέδου Γ΄ και Δ΄.\n\nΚάθε λύση είναι γραμμένη βήμα βήμα και εξηγεί γιατί διαλέγουμε αυτόν τον δρόμο.',
        [{ title: '', goal: '', exercises: pick('math', 8) }],
      ),
    ],
    [
      1,
      body(
        'roadmap',
        'math',
        'Ανάλυση σε τρεις εβδομάδες',
        1900,
        'Πλάνο επανάληψης για τον διαφορικό και τον ολοκληρωτικό λογισμό. Κάθε εβδομάδα έχει έναν στόχο και λίγες ασκήσεις.',
        [
          {
            title: 'Όρια και συνέχεια',
            goal: 'Να αναγνωρίζεις κάθε απροσδιοριστία και να διαλέγεις μέθοδο.',
            exercises: pick('math', 4, 8),
          },
          {
            title: 'Παράγωγος',
            goal: 'Ακρότατα και κυρτότητα με παραμέτρους.',
            exercises: pick('math', 4, 12),
          },
          {
            title: 'Ολοκλήρωμα',
            goal: 'Εμβαδά χωρίς λάθη προσήμου.',
            exercises: pick('math', 4, 16),
          },
        ],
      ),
    ],
    [
      2,
      body(
        'pack',
        'physics',
        'Κρούσεις και ταλαντώσεις: συνδυαστικά',
        1200,
        'Προβλήματα που ενώνουν δύο κεφάλαια, όπως στο Δ΄ θέμα. Με σχήματα και πλήρεις λύσεις.',
        [{ title: '', goal: '', exercises: pick('physics', 7) }],
      ),
    ],
    [
      2,
      body(
        'pack',
        'chemistry',
        'Χημική ισορροπία από το μηδέν',
        700,
        'Από την απλή σταθερά ισορροπίας μέχρι ασκήσεις με δύο ισορροπίες μαζί.',
        [{ title: '', goal: '', exercises: pick('chemistry', 6) }],
      ),
    ],
  ];
  const products: Product[] = bodies.map(([t, b], i) => ({
    ...{ id: i + 1, teacher: t, draft: b, live: b, status: 'published', note: null },
  }));
  const next = structuredClone(bodies[0][1]);
  products.push({
    ...{ id: 5, teacher: 1, live: null, status: 'review', note: null },
    draft: { ...next, title: 'Θεωρήματα της Ανάλυσης', priceCents: 1100 },
  });
  const review = (id: number, productId: number, rating: number, text: string): Review => ({
    ...{ id, productId, rating, text, userId: `other-${id}`, at: ago(id * 6), status: 'visible' },
    reported: false,
  });
  const sale = (i: number, productId: number, buyerId: string, studentId = buyerId): Purchase => ({
    ...{ id: `sale-${i}`, productId, studentId, buyerId, status: 'paid', paidAt: ago(i * 3) },
    ...{ amountCents: products[productId - 1].live!.priceCents, receiptMark: null },
  });
  return {
    teachers: [
      teacher(
        1,
        'dev-teacher',
        'Άννα Δ.',
        ['math'],
        'Μαθηματικός με δέκα χρόνια σε τμήματα Γ΄ Λυκείου. Μου αρέσουν οι ασκήσεις που θέλουν σκέψη και όχι αποστήθιση.',
      ),
      teacher(
        2,
        'other-teacher',
        'Πέτρος Φ.',
        ['physics', 'chemistry'],
        'Φυσικός. Πιστεύω ότι ένα καλό σχήμα είναι η μισή λύση, γι’ αυτό όλες οι λύσεις μου ξεκινούν από εκεί.',
      ),
      {
        ...teacher(3, 'new-teacher', 'Ελένη Κ.', ['ancient-greek'], ''),
        bio: 'Φιλόλογος σε φροντιστήριο. Ετοιμάζω ασκήσεις πάνω στη σύνταξη του αγνώστου κειμένου.',
        ...{ status: 'pending', employment: 'private', payouts: false },
      },
    ],
    products,
    purchases: [
      sale(1, 2, 'premium'),
      sale(2, 1, 'other-1'),
      sale(3, 1, 'other-2'),
      sale(4, 3, 'other-3'),
      sale(5, 3, 'parent', 'child-anna'),
    ],
    requests: [{ studentId: 'child-nikos', productId: 2 }],
    reviews: [
      review(1, 1, 5, 'Οι λύσεις εξηγούν το γιατί. Με βοήθησαν πολύ στα ακρότατα με παράμετρο.'),
      review(2, 1, 4, 'Δύσκολες αλλά αξίζουν.'),
      review(3, 3, 5, 'Σαν τα θέματα των εξετάσεων.'),
    ],
    own: [...new Set(products.filter((p) => p.teacher === 1).flatMap((p) => idsOf(p.draft)))],
  };
}
const idsOf = (b: ProductBody) => b.sections.flatMap((s) => s.exercises);

export function market(
  m: Market,
  user: Json | null,
  exercises: Ex[],
  solved: number[],
  method: string,
  path: string,
  q: URLSearchParams,
  body: Json,
): Reply {
  const uid = user ? String(user.id) : '';
  const ex = new Map(exercises.map((x) => [x.id, x]));
  const titles = (b: ProductBody) =>
    Object.fromEntries(idsOf(b).map((id) => [id, ex.get(id)?.title]));
  const teacherOf = (p: Product) => m.teachers.find((t) => t.id === p.teacher)!;
  const onSale = (p: Product) =>
    !!p.live && p.status !== 'archived' && teacherOf(p).status === 'approved';
  const seen = (id: number) =>
    m.reviews.filter((r) => r.productId === id && r.status === 'visible');
  const card = (p: Product) => {
    const b = p.live!;
    const stars = seen(p.id).map((r) => r.rating);
    return {
      ...{ id: p.id, kind: b.kind, subject: b.subject, title: b.title, priceCents: b.priceCents },
      exercises: idsOf(b).length,
      weeks: b.kind === 'roadmap' ? b.sections.length : 0,
      teacher: { id: p.teacher, name: teacherOf(p).displayName },
      rating: stars.length ? stars.reduce((a, r) => a + r, 0) / stars.length : null,
      reviews: stars.length,
    };
  };
  const has = (id: number, who: string) =>
    m.purchases.some((s) => s.productId === id && s.studentId === who && s.status === 'paid');
  const [, area, rawId, action] = path.split('/');
  const id = Number(rawId);
  const product = m.products.find((p) => p.id === id);

  if (area === 'products' && !rawId) {
    const text = (q.get('q') ?? '').toLowerCase();
    const list = m.products
      .filter(onSale)
      .filter((p) => (p.live!.title + p.live!.description).toLowerCase().includes(text))
      .map(card)
      .filter(
        (c) =>
          (!q.get('subject') || c.subject === q.get('subject')) &&
          (!q.get('kind') || c.kind === q.get('kind')) &&
          (!q.get('maxCents') || c.priceCents <= Number(q.get('maxCents'))),
      );
    if (q.get('sort') === 'price') list.sort((a, b) => a.priceCents - b.priceCents);
    if (q.get('sort') === 'rating') list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    return [200, list];
  }
  if (area === 'teachers') {
    const t = m.teachers.find((x) => x.id === id && x.status === 'approved');
    if (!t) return fail(404);
    const { displayName: name, bio, subjects, qualifications } = t;
    return [
      200,
      {
        teacher: { id, name, bio, subjects, qualifications },
        products: m.products.filter((p) => p.teacher === id && onSale(p)).map(card),
      },
    ];
  }
  const parent = user?.role === 'parent';
  const minor =
    user?.role === 'student' &&
    (!user.birthDate || Date.now() - Date.parse(String(user.birthDate)) < 18 * 365.25 * 864e5);
  if (area === 'products' && !action) {
    const kids = uid === 'parent' ? Object.entries(KIDS) : [];
    const mine = !!product && (has(id, uid) || kids.some(([k]) => has(id, k)));
    if (!product?.live || (!onSale(product) && !mine)) return fail(404);
    const b = product.live;
    const free =
      b.kind === 'pack' ? b.sections[0].exercises.slice(0, b.free) : b.sections[0].exercises;
    const bought = has(id, uid);
    const own = teacherOf(product).userId === uid;
    const review = m.reviews.find((r) => r.productId === id && r.userId === uid);
    return [
      200,
      {
        ...card(product),
        ...{ description: b.description, onSale: onSale(product) },
        sections: b.sections.map((s) => ({
          ...s,
          exercises: s.exercises.map((x) => ({
            ...{ id: x, title: ex.get(x)?.title, difficulty: ex.get(x)?.difficulty },
            ...{ open: bought || own || free.includes(x), done: solved.includes(x) },
          })),
        })),
        comments: seen(id).filter((r) => r.text),
        me: user && {
          ...{ bought, own, parent, minor, review: review ?? null },
          asked: m.requests.some((r) => r.studentId === uid && r.productId === id),
          children: kids.map(([k, name]) => ({ id: k, name, bought: has(id, k) })),
        },
      },
    ];
  }
  if (!user) return fail(401);

  if (area === 'products' && product) {
    if (action === 'checkout') {
      const studentId = String(body.studentId ?? uid);
      if (minor) return fail(403, 'MINOR_CANNOT_PAY');
      if (has(id, studentId)) return fail(409, 'ALREADY_BOUGHT');
      m.purchases.unshift({
        ...{ id: `p${Date.now()}`, productId: id, studentId, buyerId: uid, status: 'paid' },
        ...{ paidAt: ago(0), amountCents: product.live!.priceCents, receiptMark: null },
      });
      m.requests = m.requests.filter((r) => r.studentId !== studentId || r.productId !== id);
      return [200, { url: '/agora/mou?agora=preview' }];
    }
    if (action === 'ask') {
      const who = q.get('studentId') ?? uid;
      m.requests = m.requests.filter((r) => r.studentId !== who || r.productId !== id);
      if (method === 'POST') m.requests.push({ studentId: uid, productId: id });
      return [204];
    }
    if (action === 'review') {
      const text = String(body.text);
      if (/\d{10}|@/.test(text)) return fail(400, '', { text: true });
      m.reviews = m.reviews.filter((r) => r.productId !== id || r.userId !== uid);
      m.reviews.unshift({
        ...{ id: Date.now(), productId: id, userId: uid, rating: Number(body.rating), text },
        ...{ at: ago(0), status: 'visible', reported: false },
      });
      return [200, { held: false }];
    }
  }
  if (area === 'reviews') {
    m.reviews.find((r) => r.id === id)!.reported = true;
    return [204];
  }
  if (area === 'purchases') {
    const s = m.purchases.find((x) => x.id === rawId && x.buyerId === uid);
    if (!s) return fail(404);
    s.status = 'refunded';
    return [204];
  }
  if (area === 'mine') {
    const people = [uid, ...(uid === 'parent' ? Object.keys(KIDS) : [])];
    const by = (pid: number) => m.products.find((p) => p.id === pid)!.live!;
    return [
      200,
      {
        purchases: m.purchases
          .filter((s) => people.includes(s.studentId))
          .map((s) => ({
            ...{ id: s.id, productId: s.productId, status: s.status, paidAt: s.paidAt },
            ...{ title: by(s.productId).title, kind: by(s.productId).kind },
            child: KIDS[s.studentId] ?? null,
            amountCents: s.buyerId === uid ? s.amountCents : null,
            refundable: s.buyerId === uid && s.status === 'paid' && s.paidAt > ago(14),
          })),
        requests: m.requests
          .filter((r) => people.includes(r.studentId))
          .map((r) => ({
            ...{ ...r, title: by(r.productId).title, priceCents: by(r.productId).priceCents },
            child: KIDS[r.studentId] ?? null,
          })),
      },
    ];
  }
  if (area === 'teacher')
    return teach(m, uid, minor, method, path.slice('/teacher'.length), body, ex, titles);
  return fail(404);
}

function teach(
  m: Market,
  uid: string,
  minor: boolean,
  method: string,
  path: string,
  body: Json,
  ex: Map<number, Ex>,
  titles: (b: ProductBody) => Json,
): Reply {
  const t = m.teachers.find((x) => x.userId === uid);
  if (path === '' && method === 'GET') {
    if (!t) return [200, { state: 'none' }];
    if (t.status !== 'approved') return [200, { state: t.status, note: t.note, profile: t }];
    const sales = (id: number, status: string) =>
      m.purchases.filter((s) => s.productId === id && s.status === status);
    return [
      200,
      {
        ...{
          state: t.status,
          id: t.id,
          note: null,
          profile: t,
          payouts: t.payouts,
          feePercent: FEE,
        },
        products: m.products
          .filter((p) => p.teacher === t.id)
          .map((p) => ({
            ...{
              id: p.id,
              status: p.status,
              note: p.note,
              onSale: !!p.live && p.status !== 'archived',
            },
            ...{ title: p.draft.title, kind: p.draft.kind, priceCents: p.draft.priceCents },
            ...{ sold: sales(p.id, 'paid').length, refunded: sales(p.id, 'refunded').length },
            earnedCents: sales(p.id, 'paid').reduce(
              (n, s) => n + s.amountCents * (1 - FEE / 100),
              0,
            ),
          })),
        exercises: m.own.slice(0, 3).map((id, i) => ({
          ...{ id, title: ex.get(id)?.title, students: 24 - i * 5 },
          ...{ solved: 0.62 - i * 0.17, helped: 0.2 + i * 0.15 },
        })),
      },
    ];
  }
  if (path === '' && method === 'PUT') {
    if (minor) return fail(403);
    if (t?.status === 'approved') Object.assign(t, body);
    else if (!/^\d{9}$/.test(String(body.afm))) return fail(400, '', [{ path: ['afm'] }]);
    else {
      m.teachers = m.teachers.filter((x) => x.userId !== uid);
      m.teachers.push({
        ...(body as unknown as Teacher),
        ...{ id: Date.now(), userId: uid, status: 'pending', note: null, payouts: false },
      });
    }
    return [204];
  }
  if (t?.status !== 'approved') return fail(403);
  if (path === '/payouts') return ((t.payouts = true), [200, { url: '/didasko' }]);
  const [, , rawId, action] = path.split('/');
  const p = m.products.find((x) => x.id === Number(rawId) && x.teacher === t.id);
  if (rawId && !p) return fail(404);
  if (action === 'move') {
    const to = String(body.to);
    if (to === 'review') {
      const b = p!.draft;
      const all = idsOf(b);
      const needs = [
        b.title.length < 5 && 'title',
        b.description.length < 40 && 'description',
        b.sections.some((s) => !s.exercises.length) && 'sections',
        b.kind === 'pack' && all.length < 5 && 'exercises',
        b.kind === 'roadmap' && b.sections.some((s) => s.title.length < 3) && 'weekTitle',
      ].filter(Boolean);
      if (needs.length)
        return fail(
          400,
          '',
          needs.map((k) => ({ path: [k] })),
        );
    }
    p!.status = to;
    return [204];
  }
  if (method === 'GET')
    return [
      200,
      {
        ...{ id: p!.id, status: p!.status, note: p!.note, onSale: !!p!.live, draft: p!.draft },
        titles: titles(p!.draft),
      },
    ];
  const draft = body as unknown as ProductBody;
  if (p) Object.assign(p, { draft, status: 'draft' });
  const saved = p ?? {
    ...{ id: m.products.length + 1, teacher: t.id, draft, live: null, status: 'draft', note: null },
  };
  if (!p) m.products.push(saved);
  return [200, { id: saved.id }];
}

/** The staff page. */
export function marketDesk(
  m: Market,
  user: Json,
  exercises: Ex[],
  method: string,
  path: string,
  body: Json,
): Reply {
  const admin = user.role === 'admin';
  const [, area, rawId, action] = path.split('/');
  const id = Number(rawId);
  if (!area) {
    const name = (t: number) => m.teachers.find((x) => x.id === t)!.displayName;
    return [
      200,
      {
        admin,
        teachers: admin ? m.teachers : [],
        products: m.products
          .filter((p) => p.status === 'review' || p.status === 'published')
          .map((p) => {
            const b = p.status === 'review' ? p.draft : p.live!;
            const all = idsOf(b);
            return {
              ...{ id: p.id, status: p.status, teacher: name(p.teacher), isNew: !p.live, body: b },
              titles: Object.fromEntries(
                exercises.filter((x) => all.includes(x.id)).map((x) => [x.id, x.title]),
              ),
            };
          }),
        reviews: m.reviews.filter((r) => r.reported || r.status === 'held'),
        sales: admin
          ? m.purchases.map((s) => {
              const p = m.products.find((x) => x.id === s.productId)!;
              return {
                ...{ ...s, title: p.live!.title, teacher: name(p.teacher) },
                feeCents: (s.amountCents * FEE) / 100,
              };
            })
          : [],
      },
    ];
  }
  if (area === 'products') {
    const p = m.products.find((x) => x.id === id)!;
    if (body.to === 'published') p.live = p.draft;
    Object.assign(p, { status: body.to, note: body.note || null });
  } else if (area === 'reviews') {
    const r = m.reviews.find((x) => x.id === id)!;
    Object.assign(r, { status: body.keep ? 'visible' : 'removed', reported: false });
  } else if (!admin) return fail(403);
  else if (area === 'teachers') {
    const t = m.teachers.find((x) => x.id === id)!;
    Object.assign(t, { status: body.to, note: body.note || null });
  } else if (area.startsWith('income'))
    return [
      200,
      m.teachers
        .filter((t) => t.status !== 'pending')
        .map((t) => {
          const sold = m.purchases.filter(
            (s) =>
              s.status === 'paid' && m.products.find((p) => p.id === s.productId)!.teacher === t.id,
          );
          return {
            ...{ teacher: t.displayName, legalName: t.legalName, afm: t.afm, sales: sold.length },
            teacherCents: sold.reduce((n, s) => n + s.amountCents * (1 - FEE / 100), 0),
          };
        }),
    ];
  else {
    const s = m.purchases.find((x) => x.id === rawId)!;
    if (action === 'refund') s.status = 'refunded';
    else if (method === 'PUT') s.receiptMark = String(body.mark);
  }
  return [204];
}
