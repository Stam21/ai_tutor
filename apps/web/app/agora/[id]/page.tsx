import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, subjects as allSubjects } from '@/lib/lysari';
import type { ProductPage } from '@/lib/market';
import { PageHead, subjectHead } from '../../letters';
import { size, Stars } from '../parts';
import { BuyBox } from './buy-box';
import { Reviews } from './reviews';

const T = el.market;
type Props = { params: Promise<{ id: string }> };
const load = async (id: string) =>
  /^\d{1,9}$/.test(id)
    ? api<ProductPage>(`/market/products/${id}`, (await cookies()).toString())
    : notFound();

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  return { title: `${p.title} | ${T.title}`, description: p.description.slice(0, 160) };
}

export default async function Page({ params }: Props) {
  const [p, subjects] = await Promise.all([load((await params).id), allSubjects()]);
  const { tone, letter } = subjectHead(p.subject);
  const all = p.sections.flatMap((s) => s.exercises);
  const done = all.filter((e) => e.done).length;
  const next = all.find((e) => e.open && !e.done);
  const subject = subjects.find((s) => s.slug === p.subject)?.name ?? p.subject;
  return (
    <>
      <p>
        <Link href="/agora">{T.title}</Link>
      </p>
      <PageHead
        title={p.title}
        text={`${T.kind[p.kind]}, ${subject}. ${size(p)}`}
        tone={tone}
        letter={letter}
      />
      <div className="mk-two">
        <div className="mk-stack">
          <p className="mk-text">{p.description}</p>
          <p className="row">
            <span>
              {T.by} <Link href={`/agora/kathigitis/${p.teacher.id}`}>{p.teacher.name}</Link>
            </span>
            <Stars rating={p.rating} reviews={p.reviews} />
          </p>
          <h2>{T.product.contents}</h2>
          {p.me?.bought && (
            <div className="mk-progress">
              <progress
                max={all.length}
                value={done}
                aria-label={T.product.progress(done, all.length)}
              />
              <span>{T.product.progress(done, all.length)}</span>
            </div>
          )}
          <ol className={p.kind === 'roadmap' ? 'mk-weeks' : 'mk-pack'} data-testid="contents">
            {p.sections.map((s, i) => {
              const finished = s.exercises.length > 0 && s.exercises.every((e) => e.done);
              return (
                <li key={i} className={finished ? 'finished' : undefined}>
                  {p.kind === 'roadmap' && (
                    <>
                      <h3>
                        <small>{T.week(i + 1)}</small> {s.title}
                        {finished && (
                          <span className="badge badge-published">{T.product.weekDone}</span>
                        )}
                      </h3>
                      {s.goal && (
                        <p>
                          <strong>{T.product.goal}:</strong> {s.goal}
                        </p>
                      )}
                    </>
                  )}
                  <ul className="mk-ex">
                    {s.exercises.map((e) => (
                      <li key={e.id}>
                        {e.open ? (
                          <Link href={`/lysari/askisi/${e.id}`}>{e.title}</Link>
                        ) : (
                          <span>{e.title}</span>
                        )}
                        <small>
                          {e.done
                            ? T.product.done
                            : !e.open
                              ? T.product.locked
                              : p.me?.bought || p.me?.own
                                ? el.lysari.difficultyOf(e.difficulty)
                                : T.product.sample}
                        </small>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </div>
        <BuyBox product={p} startId={next?.id} />
      </div>
      <Reviews
        productId={p.id}
        comments={p.comments}
        mine={p.me?.bought ? p.me.review : undefined}
      />
    </>
  );
}
