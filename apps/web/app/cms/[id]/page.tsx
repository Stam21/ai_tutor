import { notFound } from 'next/navigation';
import { ExerciseEditor } from '../exercise-editor';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  return <ExerciseEditor id={id} />;
}
