import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { PageHead } from '../letters';
import { Status } from './status';

const T = el.help;
export const metadata: Metadata = { title: `${T.title} | ${el.appName}`, description: T.intro };

/** Open to everyone. The contact address comes from CONTACT_EMAIL; without it that part is left out. */
export default function Page() {
  const mail = process.env.CONTACT_EMAIL;
  return (
    <div className="faq">
      <PageHead title={T.title} text={T.intro} tone="coral" letter="phi" />
      <Status />
      {T.topics.map((t) => (
        <section key={t.title}>
          <h2>{t.title}</h2>
          {t.items.map(([question, answer]) => (
            <details key={question} className="card">
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      ))}
      {mail && (
        <section className="card" data-testid="contact">
          <h2>{T.contact.title}</h2>
          <p>{T.contact.text}</p>
          <p>
            <a href={`mailto:${mail}`}>{mail}</a>
          </p>
          <p className="hint">{T.contact.security}</p>
        </section>
      )}
    </div>
  );
}
