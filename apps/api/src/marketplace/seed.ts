import { eq } from 'drizzle-orm';
import { createExercise, transitionExercise } from '../content/exercises';
import type { Db } from '../db';
import { user } from '../identity/schema';
import { product, teacher, type ProductBody } from './schema';

const TEACHER = 'dev-teacher';
const QUESTIONS: [title: string, prompt: string, value: number][] = [
  [
    'Εφαπτομένη από σημείο εκτός καμπύλης',
    'Η εφαπτομένη της $y=x^2$ από το $A(2,3)$ έχει κλίσεις με άθροισμα:',
    8,
  ],
  ['Ακρότατο με παράμετρο', 'Για ποιο $a$ η $f(x)=x^3-ax$ έχει τοπικό ελάχιστο στο $x_0=2$;', 12],
  [
    'Θεώρημα Rolle σε πολυώνυμο',
    'Το $\\xi$ του θεωρήματος Rolle για την $f(x)=x^3-12x$ στο $[0,2\\sqrt3]$ είναι:',
    2,
  ],
  [
    'Ρυθμός μεταβολής εμβαδού',
    'Η ακτίνα κύκλου μεγαλώνει με $2$ cm/s. Αν το εμβαδόν μεγαλώνει με $k\\pi$ cm²/s όταν $r=5$, βρες το $k$.',
    20,
  ],
  ['Ολοκλήρωμα απόλυτης τιμής', 'Υπολόγισε το $\\int_0^4 |x-2|\\,dx$.', 4],
  [
    'Εμβαδόν ανάμεσα σε καμπύλες',
    'Το εμβαδόν ανάμεσα στις $y=x^2$ και $y=2x$ είναι $\\frac{a}{3}$. Βρες το $a$.',
    4,
  ],
];

/** Dev only: an approved teacher with six exercises, a pack and a roadmap on sale, and an administrator. Idempotent. */
export async function seedDevMarket(db: Db) {
  const [old] = await db.select().from(teacher).where(eq(teacher.userId, TEACHER));
  if (old) return;
  await db
    .insert(user)
    .values(
      [
        { id: TEACHER, name: 'Άννα Δοκιμαστική', role: 'parent' },
        { id: 'dev-admin', name: 'Dev Admin', role: 'admin' },
      ].map((u) => ({ ...u, email: `${u.id}@example.com`, emailVerified: true })),
    )
    .onConflictDoNothing();
  const ids: number[] = [];
  for (const [i, [title, prompt, value]] of QUESTIONS.entries()) {
    const made = await createExercise(
      db,
      {
        ...{ slug: `dev-teacher-${i + 1}`, title, subject: 'math', difficulty: 4, tags: [] },
        objectiveIds: [],
        body: {
          blocks: [{ type: 'part', label: 'α', prompt, answerRef: 'a' }],
          answers: { a: { kind: 'numeric', value, tolerance: 0.01 } },
        },
        solution: { steps: [{ markdown: `Η απάντηση είναι $${value}$.` }] },
      },
      TEACHER,
      TEACHER,
    );
    if (!made.ok) throw new Error(JSON.stringify(made.error));
    const { id } = made.value as { id: number };
    for (const to of ['review', 'published'])
      await transitionExercise(db, id, { to }, 'dev-reviewer');
    ids.push(id);
  }
  const [t] = await db
    .insert(teacher)
    .values({
      ...{ userId: TEACHER, displayName: 'Άννα Δ.', subjects: ['math'], status: 'approved' },
      bio: 'Μαθηματικός με δέκα χρόνια σε τμήματα Γ΄ Λυκείου. Μου αρέσουν οι ασκήσεις που θέλουν σκέψη και όχι αποστήθιση.',
      qualifications: 'Πτυχίο Μαθηματικού, μεταπτυχιακό στη Διδακτική των Μαθηματικών.',
      ...{ legalName: 'Άννα Δοκιμαστική', afm: '090000045', employment: 'freelance' },
      ...{ stripeAccount: 'acct_dev', payouts: true },
    })
    .returning();
  const base = { subject: 'math', free: 2 };
  const pack: ProductBody = {
    ...{ ...base, kind: 'pack', title: 'Παράγωγοι και ολοκληρώματα σε βάθος', priceCents: 900 },
    description:
      'Έξι ασκήσεις για όσους έχουν τελειώσει τη θεωρία και θέλουν θέματα επιπέδου Γ΄ και Δ΄, με αναλυτικές λύσεις.',
    sections: [{ title: '', goal: '', exercises: ids }],
  };
  const roadmap: ProductBody = {
    ...{ ...base, kind: 'roadmap', title: 'Ανάλυση σε τρεις εβδομάδες', priceCents: 1900 },
    description:
      'Πλάνο επανάληψης για τον διαφορικό και τον ολοκληρωτικό λογισμό. Κάθε εβδομάδα έχει έναν στόχο και λίγες ασκήσεις.',
    sections: [
      {
        title: 'Παράγωγος',
        goal: 'Εφαπτομένη και ακρότατα με παραμέτρους.',
        exercises: ids.slice(0, 2),
      },
      { title: 'Θεωρήματα', goal: 'Rolle και ρυθμός μεταβολής.', exercises: ids.slice(2, 4) },
      { title: 'Ολοκλήρωμα', goal: 'Εμβαδά χωρίς λάθη προσήμου.', exercises: ids.slice(4) },
    ],
  };
  await db.insert(product).values(
    [pack, roadmap].map((body) => ({
      ...{ teacherId: t.id, draft: body, live: body, status: 'published' },
    })),
  );
}
