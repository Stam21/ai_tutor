import { PERSONAS, persona, reset, setPersona } from './mock-api'; // first: patches fetch before the auth client captures it
import {
  Component,
  Suspense,
  use,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import RootLayout from '../app/layout';
import CmsLayout from '../app/cms/layout';
import CommunityLayout from '../app/koinotita/layout';
import MarketLayout from '../app/agora/layout';
import LysariLayout from '../app/lysari/layout';
import LysariError from '../app/lysari/error';
import Loading from '../app/lysari/loading';
import Missing from '../app/lysari/not-found';
import { NotFound, setParams, useLocationKey, usePathname, withBase } from './next';

type Props = { params: Promise<unknown>; searchParams: Promise<unknown> };
type Mod = {
  default: ComponentType<Props>;
  metadata?: { title?: string };
  generateMetadata?: (p: Props) => Promise<{ title?: string }>;
};

const routes = Object.entries(import.meta.glob<Mod>('../app/**/page.tsx'))
  .map(([file, load]) => {
    const route = file.slice('../app'.length, -'/page.tsx'.length) || '/';
    return { route, load, re: new RegExp(`^${route.replace(/\[(\w+)\]/g, '(?<$1>[^/]+)')}/?$`) };
  })
  .filter((r) => r.route !== '/e2e-fixture')
  .sort((a, b) => a.route.split('[').length - b.route.split('[').length); // static segments win

async function render(pathname: string): Promise<ReactElement> {
  const hit = routes.find((r) => r.re.test(pathname));
  if (!hit) throw new NotFound();
  const params = { ...hit.re.exec(pathname)!.groups };
  setParams(params);
  const mod = await hit.load();
  const props: Props = {
    params: Promise.resolve(params),
    searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(location.search))),
  };
  const meta = (await mod.generateMetadata?.(props)) ?? mod.metadata;
  document.title = `${meta?.title ?? 'Πανελλαδικές Prep'} (preview)`;
  const Page = mod.default;
  // Async server pages are plain functions returning elements; everything else renders as a component.
  return Page.constructor.name === 'AsyncFunction' ? (
    await (Page as unknown as (p: Props) => Promise<ReactElement>)(props)
  ) : (
    <Page {...props} />
  );
}

let cached: { key: string; page: Promise<ReactElement> } | undefined;
function Page() {
  const pathname = usePathname();
  // Query-only changes re-run the page but keep its client state, as in Next.
  const key = `${useLocationKey()} ${pathname}`;
  if (cached?.key !== key) cached = { key, page: render(pathname) };
  const el = use(cached.page);
  const Layout = pathname.startsWith('/cms')
    ? CmsLayout
    : pathname.startsWith('/lysari')
      ? LysariLayout
      : pathname.startsWith('/koinotita')
        ? CommunityLayout
        : /^\/(agora|didasko)/.test(pathname)
          ? MarketLayout
          : null;
  return Layout ? <Layout>{el}</Layout> : el;
}

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError = (error: Error) => ({ error });
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return error instanceof NotFound ? (
      <Missing />
    ) : (
      <LysariError error={error} reset={() => this.setState({ error: undefined })} />
    );
  }
}

const reloadHome = () => location.assign(withBase('/'));
const PreviewBar = () => (
  <aside
    aria-label="Preview controls"
    style={{
      display: 'flex',
      flexWrap: 'wrap',
      gap: 8,
      alignItems: 'center',
      padding: '6px 12px',
      background: 'var(--warn-bg)',
      color: 'var(--warn-fg)',
      fontSize: 14,
    }}
  >
    <strong>Preview: mock data</strong>
    <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
      View as
      <select
        data-testid="persona"
        style={{ width: 'auto', margin: 0 }}
        value={persona()}
        onChange={(e) => (setPersona(e.target.value), reloadHome())}
      >
        {Object.entries(PERSONAS).map(([k, p]) => (
          <option key={k} value={k}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
    <button type="button" className="btn secondary" onClick={() => (reset(), reloadHome())}>
      Reset data
    </button>
  </aside>
);

function App() {
  const pathname = usePathname();
  // RootLayout returns <html><body>…; the document already has both, so only the body's children are mounted.
  const html = RootLayout({
    children: (
      <Boundary key={pathname}>
        <Suspense fallback={<Loading />}>
          <Page />
        </Suspense>
      </Boundary>
    ),
  }) as ReactElement<{ children: ReactElement<{ children: ReactNode }> }>;
  return (
    <>
      <PreviewBar />
      {html.props.children.props.children}
    </>
  );
}

createRoot(document.body).render(<App />);
