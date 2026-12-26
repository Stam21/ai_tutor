import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { ChevronIcon } from '../../icons';

export const SOURCES = ['Πανελλαδικές', 'Τράπεζα Θεμάτων', 'original'];
export const SETS = ['past_papers_by_chapter', 'chapter_review'];
export type F = {
  chapter?: string;
  difficulty?: string;
  source?: string;
  set?: string;
  unsolved?: boolean;
  inSyllabus?: boolean;
  page?: number;
};

/** Builds the URL for the current filters with some changed; page resets to 1 unless given. A set drops source. */
export function hrefOf(
  base: string,
  f: F,
  change: Partial<Record<keyof F, string | number | boolean | undefined>> = {},
) {
  const m = { ...f, page: undefined, ...change } as Record<
    string,
    string | number | boolean | undefined
  >;
  if (m.set) m.source = undefined;
  const u = new URLSearchParams();
  for (const k of ['chapter', 'difficulty', 'source', 'set']) if (m[k]) u.set(k, String(m[k]));
  if (m.unsolved) u.set('unsolved', 'true');
  if (m.inSyllabus) u.set('inSyllabus', 'true');
  if (Number(m.page) > 1) u.set('page', String(m.page));
  return u.size ? `${base}?${u}` : base;
}

const Chip = ({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) => (
  <Link href={href} scroll={false} className="chip" aria-current={on ? 'true' : undefined}>
    {children}
  </Link>
);
const Off = ({ hint, children }: { hint: string; children: React.ReactNode }) => (
  <button type="button" className="chip off" aria-disabled="true" aria-describedby={hint}>
    {children}
  </button>
);
const Check = () => (
  <svg
    viewBox="0 0 24 24"
    width={18}
    height={18}
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    aria-hidden="true"
    style={{ marginInlineEnd: 6 }}
  >
    <path d="M5 12l5 5 9-10" />
  </svg>
);

export function SetChooser({ base, f }: { base: string; f: F }) {
  const noChapter = !f.chapter;
  return (
    <div>
      <p id="set-h" className="label">
        {el.lysari.set}
      </p>
      <div className="chips" role="group" aria-labelledby="set-h">
        <Chip href={hrefOf(base, f, { set: undefined })} on={!f.set}>
          {el.lysari.setAll}
        </Chip>
        <Chip
          href={hrefOf(base, f, { set: 'past_papers_by_chapter' })}
          on={f.set === 'past_papers_by_chapter'}
        >
          {el.lysari.setPastPapers}
        </Chip>
        {noChapter ? (
          <Off hint="set-hint">{el.lysari.setChapterReview}</Off>
        ) : (
          <Chip href={hrefOf(base, f, { set: 'chapter_review' })} on={f.set === 'chapter_review'}>
            {el.lysari.setChapterReview}
          </Chip>
        )}
      </div>
      {noChapter && (
        <p id="set-hint" className="hint">
          {el.lysari.setChapterHint}
        </p>
      )}
    </div>
  );
}

export function Filters({
  base,
  f,
  signedIn,
  count,
}: {
  base: string;
  f: F;
  signedIn: boolean;
  count: number;
}) {
  const t = (k: 'unsolved' | 'inSyllabus') => (
    <Chip href={hrefOf(base, f, { [k]: f[k] ? undefined : true })} on={!!f[k]}>
      {f[k] && <Check />}
      {el.lysari[k]}
    </Chip>
  );
  return (
    <details className="filters">
      <summary>
        <span>{el.lysari.filters}</span>
        {count > 0 && <span className="badge badge-review">{el.lysari.activeCount(count)}</span>}
        <ChevronIcon />
      </summary>
      <div className="filters-body">
        <div>
          <p id="diff-h" className="label">
            {el.lysari.difficulty}
          </p>
          <div className="chips" role="group" aria-labelledby="diff-h">
            {[undefined, '1', '2', '3', '4', '5'].map((d) => (
              <Chip
                key={d ?? 'all'}
                href={hrefOf(base, f, { difficulty: d })}
                on={d === f.difficulty}
              >
                {d ? el.lysari.level(Number(d)) : el.lysari.allDifficulties}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p id="src-h" className="label">
            {el.lysari.source}
          </p>
          <div className="chips" role="group" aria-labelledby="src-h">
            {f.set ? (
              <>
                <Chip href={hrefOf(base, f, {})} on>
                  {el.lysari.allSources}
                </Chip>
                {SOURCES.map((s) => (
                  <Off key={s} hint="src-hint">
                    {el.lysari.sourceName(s)}
                  </Off>
                ))}
              </>
            ) : (
              <>
                <Chip href={hrefOf(base, f, { source: undefined })} on={!f.source}>
                  {el.lysari.allSources}
                </Chip>
                {SOURCES.map((s) => (
                  <Chip key={s} href={hrefOf(base, f, { source: s })} on={f.source === s}>
                    {el.lysari.sourceName(s)}
                  </Chip>
                ))}
              </>
            )}
          </div>
          {f.set && (
            <p id="src-hint" className="hint">
              {el.lysari.sourceHint}
            </p>
          )}
        </div>
        <div>
          <p id="tog-h" className="label">
            {el.lysari.filters}
          </p>
          <div className="chips" role="group" aria-labelledby="tog-h">
            {signedIn ? t('unsolved') : <Off hint="uns-hint">{el.lysari.unsolved}</Off>}
            {t('inSyllabus')}
          </div>
          {!signedIn && (
            <p id="uns-hint" className="hint">
              {el.lysari.unsolvedHint} <Link href="/syndesi">{el.nav.signIn}</Link>
            </p>
          )}
        </div>
        {count > 0 && (
          <Link
            href={hrefOf(base, { chapter: f.chapter })}
            scroll={false}
            className="btn secondary"
          >
            {el.lysari.clearFilters}
          </Link>
        )}
      </div>
    </details>
  );
}
