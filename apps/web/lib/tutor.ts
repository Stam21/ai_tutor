import { useEffect, useState } from 'react';
import type { AnswerPayload } from '@ai-tutor/content-schema'; // type-only

export type Question =
  | { kind: 'step'; attemptId: number; step: number }
  | { kind: 'mistake'; attemptId: number; answers: Record<string, AnswerPayload> }
  | { kind: 'feedback'; attemptId: number; part: string };
export type Explanation = { id: number; text: string; helpful: boolean | null; distress: boolean };

/** Whether there are AI explanations, for one exercise or at all. False until known. */
export function useTutorOn(exerciseId?: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let left = false;
    fetch(`/api/tutor/state${exerciseId ? `?exercise=${exerciseId}` : ''}`)
      .then(async (r) => r.ok && (await r.json()).on === true)
      .catch(() => false)
      .then((x) => !left && setOn(x));
    return () => void (left = true);
  }, [exerciseId]);
  return on;
}
