// Browser stand-ins for the next/* modules the app imports (aliased in vite.config.ts).
import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const withBase = (href: string) => (href.startsWith('/') ? BASE + href : href);

const listeners = new Set<() => void>();
let nonce = 0;
const changed = () => {
  nonce++;
  listeners.forEach((l) => l());
};
window.addEventListener('popstate', changed);
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const path = () => decodeURIComponent(location.pathname.slice(BASE.length)) || '/';

/** Changes on every navigation and refresh, so it also keys re-runs of the async pages. */
export const useLocationKey = () => useSyncExternalStore(subscribe, () => nonce);

type Opts = { scroll?: boolean };
function go(href: string, how: 'pushState' | 'replaceState', o?: Opts) {
  history[how](null, '', withBase(href));
  changed();
  if (o?.scroll !== false) scrollTo(0, 0);
}
const router = {
  push: (href: string, o?: Opts) => go(href, 'pushState', o),
  replace: (href: string, o?: Opts) => go(href, 'replaceState', o),
  refresh: changed,
  back: () => history.back(),
};
export const useRouter = () => router;
export const usePathname = () => useSyncExternalStore(subscribe, path);
export function useSearchParams() {
  const s = useSyncExternalStore(subscribe, () => location.search);
  return useMemo(() => new URLSearchParams(s), [s]);
}

let params: Record<string, string> = {};
export const setParams = (p: Record<string, string>) => (params = p);
export const useParams = () => params;

export class NotFound extends Error {}
export const notFound = (): never => {
  throw new NotFound();
};

// Any non-empty cookie makes lib/lysari ask the mock API for the session.
export const cookies = async () => ({ toString: () => 'preview=1' });
export const headers = async () => new Map([['cookie', 'preview=1']]);

export const Noto_Sans = () => ({ className: '' }); // shortcut: system font, self-host Noto Sans here if typography must be judged

export default function Link({
  href,
  onClick,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.push(href);
  };
  return <a href={withBase(href)} onClick={click} {...rest} />;
}

declare global {
  interface Window {
    __previewAssign: (href: string) => void;
  }
}
window.__previewAssign = (href) => location.assign(withBase(href));

// Plain GET forms (search) navigate to a root-relative action, which would leave the base path.
document.addEventListener('submit', (e) => {
  const f = e.target as HTMLFormElement;
  const action = f.getAttribute('action');
  if (e.defaultPrevented || !action?.startsWith('/')) return;
  e.preventDefault();
  router.push(`${action}?${new URLSearchParams(new FormData(f) as never)}`);
});
