import Link from 'next/link';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { subjects, signedIn } from '../../../lib/lysari';
import { Breadcrumb } from '../breadcrumb';
import { SignInPrompt } from '../signin-prompt';
import { ExerciseView, loadExercise } from '../askisi/[id]/exercise-view';
import { ChevronIcon } from '../../icons';
import { PageHead } from '../../letters';

export const metadata: Metadata = { title: `${el.adaptive.title} | ${el.appName}` };

const API = process.env.API_URL ?? 'http://localhost:4000';
type Next = {
  reason: 'review' | 'weak_objective' | 'start';
  objectiveId?: number;
  exercise: { id: number };
};
type Node = { objectives?: { id: number; description: string }[] } & Record<string, unknown>;

// Depth-first search of the nested subject tree (books > chapters > sections > topics > objectives) for the objective's description.
const findObjective = (node: unknown, id: number): string | undefined => {
  if (!node || typeof node !== 'object') return undefined;
  const n = node as Node;
  const hit = n.objectives?.find((o) => o.id === id);
  if (hit) return hit.description;
  for (const v of Object.values(n)) {
    for (const c of Array.isArray(v) ? v : []) {
      const r = findObjective(c, id);
      if (r) return r;
    }
  }
  return undefined;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string | string[]; exclude?: string | string[] }>;
}) {
  const cookie = (await headers()).get('cookie') ?? '';
  const head = (
    <>
      <Breadcrumb
        items={[{ label: el.lysari.title, href: '/lysari' }, { label: el.adaptive.title }]}
      />
      <PageHead title={el.adaptive.title} text={el.home.forMe} tone="mint" letter="delta" />
    </>
  );
  if (!(await signedIn(cookie)))
    return (
      <>
        {head}
        <SignInPrompt message={el.adaptive.signIn} />
      </>
    );

  const sp = await searchParams;
  const raw = sp.subject;
  const exclude =
    typeof sp.exclude === 'string' &&
    /^[1-9]\d*$/.test(sp.exclude) &&
    Number.isSafeInteger(Number(sp.exclude))
      ? sp.exclude
      : undefined;
  const list = await subjects();
  const subject = list.find((s) => s.slug === (typeof raw === 'string' ? raw : undefined));
  if (!subject) {
    return (
      <>
        {head}
        <p className="hint">{el.adaptive.intro}</p>
        {list.length === 0 ? (
          <p className="notice">{el.lysari.noSubjects}</p>
        ) : (
          <div className="grid">
            {list.map((s) => (
              <Link
                key={s.id}
                href={`/lysari/gia-mena?subject=${s.slug}`}
                className="card card-link subject"
              >
                <span className="tile" aria-hidden="true">
                  {s.name.charAt(0)}
                </span>
                <h3>{s.name}</h3>
                <ChevronIcon />
              </Link>
            ))}
          </div>
        )}
      </>
    );
  }

  // shortcut: a 404 from /next means "nothing to practise" here, not a missing page, so api() (which calls notFound()) is not used.
  const r = await fetch(
    `${API}/api/progress/next?subject=${subject.id}${exclude ? `&exclude=${exclude}` : ''}`,
    { cache: 'no-store', headers: { cookie } },
  );
  if (r.status === 401)
    return (
      <>
        {head}
        <SignInPrompt message={el.adaptive.signIn} />
      </>
    );
  if (r.status === 404) {
    return (
      <>
        {head}
        <p className="notice" data-testid="gia-mena-empty">
          {el.adaptive.empty}
        </p>
        <Link href="/lysari/gia-mena" className="btn secondary" data-testid="gia-mena-other">
          {el.adaptive.otherSubject}
        </Link>
      </>
    );
  }
  if (!r.ok) throw new Error(`API ${r.status}`);
  const next: Next = await r.json();

  let reason: string = el.adaptive.reasonStart;
  if (next.reason === 'review') reason = el.adaptive.reasonReview;
  else if (next.reason === 'weak_objective') {
    const tree = await fetch(`${API}/api/subjects/${subject.id}/tree`, { cache: 'no-store' }).then(
      (t) => (t.ok ? t.json() : null),
    );
    const name = next.objectiveId === undefined ? undefined : findObjective(tree, next.objectiveId);
    reason = name ? el.adaptive.reasonWeak(name) : el.adaptive.reasonWeakNoName;
  }
  const ex = await loadExercise(next.exercise.id);
  return (
    <>
      {head}
      <p className="notice" data-testid="gia-mena-reason">
        <strong>{el.adaptive.why}</strong> {reason}
      </p>
      <ExerciseView ex={ex} h2 />
      <div className="row stack-sm">
        <Link
          href={`/lysari/gia-mena?subject=${subject.slug}&exclude=${ex.id}`}
          className="btn"
          data-testid="gia-mena-next"
        >
          {el.adaptive.next}
        </Link>
        <Link href="/lysari/gia-mena" className="btn secondary" data-testid="gia-mena-other">
          {el.adaptive.otherSubject}
        </Link>
      </div>
    </>
  );
}
