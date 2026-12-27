import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, subjects as allSubjects } from '@/lib/lysari';
import type { ProductCard } from '@/lib/market';
import { PageHead } from '../../../letters';
import { Products } from '../../parts';

const T = el.market;
type Front = {
  teacher: { id: number; name: string; bio: string; subjects: string[]; qualifications: string };
  products: ProductCard[];
};
type Props = { params: Promise<{ id: string }> };
const load = (id: string) =>
  /^\d{1,9}$/.test(id) ? api<Front>(`/market/teachers/${id}`) : notFound();

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { teacher } = await load((await params).id);
  return { title: `${teacher.name} | ${T.title}`, description: teacher.bio.slice(0, 160) };
}

export default async function Page({ params }: Props) {
  const [{ teacher, products }, subjects] = await Promise.all([
    load((await params).id),
    allSubjects(),
  ]);
  const names = subjects.filter((s) => teacher.subjects.includes(s.slug)).map((s) => s.name);
  return (
    <>
      <p>
        <Link href="/agora">{T.title}</Link>
      </p>
      <PageHead title={teacher.name} text={names.join(', ')} tone="coral" letter="delta" />
      <section className="card mk-stack">
        <p className="mk-text">{teacher.bio}</p>
        <h2>{T.storefront.qualifications}</h2>
        <p className="mk-text">{teacher.qualifications}</p>
      </section>
      <h2>{T.storefront.products}</h2>
      {products.length ? (
        <Products items={products} subjects={subjects} />
      ) : (
        <p className="notice">{T.empty}</p>
      )}
    </>
  );
}
