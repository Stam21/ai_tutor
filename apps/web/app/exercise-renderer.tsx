import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { ExerciseBody } from '@ai-tutor/content-schema'; // type-only: erased at build, no transpile needed
import { ImageBlock } from './image-block';
import { el } from '@ai-tutor/i18n';

// Splits on $$display$$ and $inline$; htmlAndMathml keeps MathML for screen readers.
// shortcut: no Markdown beyond paragraph breaks, swap in a Markdown lib when authors need bold/lists.
export function Rich({ src }: { src: string }) {
  const parts = src.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const display = p.startsWith('$$');
        try {
          // throwOnError: true so a bad formula is detectable; KaTeX would otherwise paint it red.
          const html = katex.renderToString(p.slice(display ? 2 : 1, display ? -2 : -1), {
            displayMode: display,
            output: 'htmlAndMathml',
            throwOnError: true,
          });
          return display ? (
            <span
              key={i}
              className="math-display"
              tabIndex={0}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
          );
        } catch {
          return (
            <span key={i}>
              <code
                className={`math-fallback${display ? ' block' : ''}`}
                title={el.render.formulaError}
              >
                {p}
              </code>
              <span className="visually-hidden">{el.render.formulaError}</span>
            </span>
          );
        }
      })}
    </>
  );
}

export function ExerciseRenderer({
  body,
  mediaUrl = (id) => `/api/media/${encodeURIComponent(id)}`,
}: {
  body: Pick<ExerciseBody, 'blocks'>;
  mediaUrl?: (mediaId: string) => string;
}) {
  return (
    <div className="exercise">
      {body.blocks.map((b, i) => {
        switch (b.type) {
          case 'text':
            return (
              <div key={i}>
                {b.markdown.split(/\n{2,}/).map((para, j) => (
                  <p key={j}>
                    <Rich src={para} />
                  </p>
                ))}
              </div>
            );
          case 'image':
            return <ImageBlock key={i} src={mediaUrl(b.mediaId)} alt={b.alt} />;
          case 'graph': {
            // alt/caption are not in the schema yet (config is unvalidated); fall back to graphNoAlt.
            const alt = typeof b.config.alt === 'string' && b.config.alt ? b.config.alt : undefined;
            const caption = typeof b.config.caption === 'string' ? b.config.caption : undefined;
            return (
              <figure key={i} className="media" role="img" aria-label={alt ?? el.render.graphNoAlt}>
                <div className="graph-box">{el.render.graphStatic}</div>
                <figcaption>
                  {alt ?? el.render.graphNoAlt}
                  {caption && ` ${caption}`}
                </figcaption>
              </figure>
            );
          }
          case 'part':
            return (
              <p key={i} className="exercise-part">
                <strong aria-label={`${el.exercise.part} ${b.label}`}>{b.label})</strong>{' '}
                <Rich src={b.prompt} />
              </p>
            );
          case 'table':
            return (
              <div key={i} className="exercise-table" tabIndex={0}>
                <table>
                  {b.header && (
                    <thead>
                      <tr>
                        {b.header.map((h, j) => (
                          <th key={j} scope="col">
                            <Rich src={h} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k}>
                            <Rich src={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'code':
            return (
              <pre key={i} data-language={b.language} tabIndex={0}>
                <code>{b.source}</code>
              </pre>
            );
          default:
            return (
              <p key={i} role="note">
                {el.exercise.unsupportedBlock}
              </p>
            );
        }
      })}
    </div>
  );
}
