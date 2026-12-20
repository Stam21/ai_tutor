const KEY = 'attempt-queue';
export type QueuedAttempt = { idempotencyKey: string } & Record<string, unknown>;

export function load(): QueuedAttempt[] {
  try {
    const q: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(q) ? q.filter((a) => typeof a?.idempotencyKey === 'string') : [];
  } catch {
    return [];
  }
}

const save = (q: QueuedAttempt[]) => localStorage.setItem(KEY, JSON.stringify(q));

export function enqueue(a: QueuedAttempt) {
  const q = load();
  if (!q.some((x) => x.idempotencyKey === a.idempotencyKey)) save([...q, a]);
}

let draining: Promise<void> | null = null;

/** Sends each queued attempt once; keeps it unless the server answered 2xx or 409. Concurrent calls share one run. */
export function drain(send: (a: QueuedAttempt) => Promise<{ status: number }>): Promise<void> {
  // Cleared via .finally on the promise: an async body with nothing to await would clear it before it is assigned.
  return (draining ??= (async () => {
    for (const a of load()) {
      try {
        const { status } = await send(a);
        if ((status >= 200 && status < 300) || status === 409)
          save(load().filter((x) => x.idempotencyKey !== a.idempotencyKey));
      } catch {
        return; // still offline: keep the rest for the next reconnect
      }
    }
  })().finally(() => (draining = null)));
}
