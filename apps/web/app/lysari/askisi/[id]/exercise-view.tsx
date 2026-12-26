import { el } from '@ai-tutor/i18n';
import type { ExerciseBody } from '@ai-tutor/content-schema';
import { ExerciseRenderer } from '../../../exercise-renderer';
import { api, type Card } from '../../../../lib/lysari';
import { ExerciseTalk } from '../../../koinotita/exercise-talk';
import { BookmarkToggle } from './bookmark-toggle';
import { Level } from '../../problems';
import { NoteEditor } from './note-editor';
import { Player } from './player';
import type { Input } from './answer-inputs';

export type Detail = Card & {
  blocks: ExerciseBody['blocks'];
  exerciseVersionId: number;
  inputs: Record<string, Input>;
};
export const loadExercise = (id: string | number, cookie?: string) =>
  api<Detail>(`/exercises/${id}`, cookie);

/** Title row, meta, statement, player and note. `h2` demotes the title when the host page owns the h1. */
export function ExerciseView({ ex, h2 }: { ex: Detail; h2?: boolean }) {
  const tags = ex.tags.map(el.lysari.tagName).filter(Boolean);
  const meta = [
    ex.source && `${el.lysari.source}: ${el.lysari.sourceName(ex.source)}`,
    ...tags,
  ].filter(Boolean);
  const Title = h2 ? 'h2' : 'h1';
  return (
    <>
      <div className="player">
        <section className="card pane" aria-label={el.player.statement}>
          <div className="title-row">
            <Title>{ex.title}</Title>
            <BookmarkToggle exerciseId={ex.id} />
          </div>
          <p className="ex-meta">
            <Level d={ex.difficulty} />
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </p>
          <ExerciseRenderer body={{ blocks: ex.blocks }} />
        </section>
        <div className="pane">
          <Player
            key={ex.id}
            exerciseId={ex.id}
            exerciseVersionId={ex.exerciseVersionId}
            inputs={ex.inputs}
            parts={ex.blocks.flatMap((b) =>
              b.type === 'part' ? [{ ref: b.answerRef, label: b.label }] : [],
            )}
          />
          <NoteEditor exerciseId={ex.id} />
          <ExerciseTalk exerciseId={ex.id} />
        </div>
      </div>
    </>
  );
}
