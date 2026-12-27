'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { Subject } from '@/lib/lysari';
import { send } from '@/lib/market';
import { useJson } from '../monomaxies/parts';

const T = el.market.teach.form;
export type TeacherProfile = {
  displayName: string;
  bio: string;
  subjects: string[];
  qualifications: string;
  legalName: string;
  afm: string;
  employment: string;
};

/** The application. After approval only the public part can change. */
export function ApplyForm({
  profile: p,
  approved,
  onSaved,
}: {
  profile?: TeacherProfile;
  approved?: boolean;
  onSaved: () => void;
}) {
  const { data: subjects } = useJson<Subject[]>('/api/subjects');
  const [employment, setEmployment] = useState(p?.employment ?? '');
  const [state, setState] = useState<{ busy?: boolean; saved?: boolean; error?: string }>({});

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '');
    setState({ busy: true });
    const r = await send('PUT', '/market/teacher', {
      ...{ displayName: text('displayName'), bio: text('bio'), subjects: f.getAll('subjects') },
      ...(approved
        ? {
            ...{ qualifications: p!.qualifications, legalName: p!.legalName, afm: p!.afm },
            employment,
          }
        : {
            ...{ qualifications: text('qualifications'), legalName: text('legalName') },
            ...{ afm: text('afm').replace(/\s/g, ''), employment },
          }),
      ownWork: true, // the box below is required
    });
    if (!r.ok)
      return setState({
        error: r.issues.includes('afm')
          ? T.afmError
          : r.issues.includes('text')
            ? T.contact
            : r.status === 403
              ? T.adults
              : r.status === 400
                ? T.invalid
                : r.error,
      });
    setState({ saved: true });
    if (!approved) onSaved();
  }
  return (
    <form className="mk-stack" onSubmit={submit} data-testid="apply">
      <fieldset className="card mk-stack">
        <legend>{T.public}</legend>
        <label>
          {T.displayName}
          <input
            name="displayName"
            required
            minLength={3}
            maxLength={60}
            defaultValue={p?.displayName}
          />
        </label>
        <label>
          {T.bio}
          <textarea
            name="bio"
            required
            minLength={40}
            maxLength={1500}
            rows={4}
            defaultValue={p?.bio}
          />
          <span className="hint">{T.bioHint}</span>
        </label>
        <fieldset>
          <legend>{T.subjects}</legend>
          <div className="mk-checks">
            {subjects?.map((s) => (
              <label key={s.slug} className="check">
                <input
                  type="checkbox"
                  name="subjects"
                  value={s.slug}
                  defaultChecked={p?.subjects.includes(s.slug)}
                />
                <span>{s.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {!approved && (
          <label>
            {T.qualifications}
            <textarea
              name="qualifications"
              required
              minLength={10}
              maxLength={1000}
              rows={3}
              defaultValue={p?.qualifications}
            />
            <span className="hint">{T.qualificationsHint}</span>
          </label>
        )}
      </fieldset>
      {!approved && (
        <>
          <fieldset className="card mk-stack">
            <legend>{T.private}</legend>
            <p className="hint">{T.privateHint}</p>
            <label>
              {T.legalName}
              <input
                name="legalName"
                required
                minLength={5}
                maxLength={120}
                autoComplete="name"
                defaultValue={p?.legalName}
              />
            </label>
            <label>
              {T.afm}
              <input
                name="afm"
                required
                inputMode="numeric"
                pattern="[0-9 ]{9,11}"
                autoComplete="off"
                defaultValue={p?.afm}
              />
            </label>
            <label>
              {T.employment}
              <select required value={employment} onChange={(e) => setEmployment(e.target.value)}>
                <option value="" />
                {Object.entries(T.employments).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {employment === 'public' && <p className="notice">{T.publicNote}</p>}
          </fieldset>
          <label className="check">
            <input type="checkbox" name="ownWork" required />
            <span>{T.ownWork}</span>
          </label>
        </>
      )}
      {state.error && (
        <p role="alert" className="error">
          {state.error}
        </p>
      )}
      <button className="btn" disabled={state.busy}>
        {approved ? T.save : T.send}
      </button>
      <span role="status">{state.saved && T.saved}</span>
    </form>
  );
}
