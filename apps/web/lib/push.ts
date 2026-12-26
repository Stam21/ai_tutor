import { call } from './community';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Asks the browser for permission and tells the API where to send. False when the student said no or it failed. */
export async function turnPushOn(key: string) {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return false;
    await navigator.serviceWorker.register('/push.js');
    const { pushManager } = await navigator.serviceWorker.ready;
    const old = await pushManager.getSubscription();
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
    const sub =
      old ??
      (await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)),
      }));
    const { endpoint, keys } = sub.toJSON();
    return (await call('PUT', '/devices', { endpoint, keys })).ok;
  } catch {
    return false;
  }
}

/** This device stops; other devices of the member keep their notices. */
export async function turnPushOff() {
  const reg = await navigator.serviceWorker.getRegistration('/push.js').catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await call('DELETE', '/devices', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
