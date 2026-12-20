/* global process, console, fetch */
// Smoke: browse -> answer -> check -> reveal for one exercise of each answer type.
// Usage: node scripts/smoke-practice.mjs [baseUrl=http://localhost:4000]
// Auth: SMOKE_COOKIE (a session cookie) or, outside production, POST /api/dev/sign-in.
const base = (process.argv[2] ?? 'http://localhost:4000').replace(/\/$/, '');
const api = base + '/api';

// slug -> correct payload for answer "a". Ordering has no answer payload yet, so it is not covered.
const cases = {
  'dev-paragogos': { type: 'choices', selected: [0] },
  'dev-multi-select': { type: 'choices', selected: [0, 2] },
  'dev-true-false': { type: 'true_false', value: 'Σωστό' },
  'dev-numeric': { type: 'numeric', value: 4 },
  'dev-fill-blank': { type: 'fill_blank', blanks: ['2x', 'άρτια'] },
  'dev-matching': {
    type: 'matching',
    pairs: [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  },
  'dev-expression': { type: 'math', latex: '2x+2' }, // goes through the math grader
  'dev-free-text': {
    type: 'free_text',
    text: 'Είναι πολυώνυμο, άρα παραγωγίσιμη.',
    selfAssessment: 'Σωστό',
  }, // self-assessed
};

let cookie = process.env.SMOKE_COOKIE ?? '';
const call = async (method, path, body) => {
  const res = await fetch(api + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { res, json };
};
const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function main() {
  if (!cookie) {
    const { res } = await call('POST', '/dev/sign-in', {});
    must(res.ok, `no SMOKE_COOKIE and /dev/sign-in answered ${res.status}`);
    cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  }
  const list = (await call('GET', '/exercises?subject=math&limit=50')).json.items;
  must(Array.isArray(list), 'browse: /exercises did not return a list');
  const sess = (await call('POST', '/practice/sessions')).json;
  must(sess.id, 'could not start a session');

  let failed = 0;
  for (const [slug, answer] of Object.entries(cases)) {
    try {
      const card = list.find((e) => e.slug === slug);
      must(card, 'browse: not in the list (seed missing?)');
      const { json: ex } = await call('GET', `/exercises/${card.id}`);
      must(ex.exerciseVersionId, 'detail has no exerciseVersionId');
      const { res: cr, json: chk } = await call('POST', '/practice/check', {
        exerciseId: card.id,
        answers: { a: answer },
      });
      if (cr.status === 503)
        throw new Error(
          'GRADER UNREACHABLE via the API (503 from /practice/check); check MATH_GRADER_URL and the grader service',
        );
      must(cr.ok, `check answered ${cr.status} ${JSON.stringify(chk)}`);
      const want = slug === 'dev-free-text' ? null : true;
      must(chk.results.a === want, `check result ${chk.results.a}, expected ${want}`);
      const at = await call('POST', '/practice/attempts', {
        idempotencyKey: `smoke-${slug}-${Date.now()}`,
        exerciseVersionId: ex.exerciseVersionId,
        sessionId: sess.id,
        answer,
        correct: want ?? undefined,
        timeSpentMs: 1000,
      });
      must(at.res.ok, `attempt answered ${at.res.status}`);
      const rv = await call('POST', '/practice/reveal', { attemptId: at.json.id, level: 'full' });
      must(rv.res.ok && rv.json.steps?.length, `reveal answered ${rv.res.status}`);
      console.log(`PASS ${slug} (${answer.type})`);
    } catch (e) {
      failed++;
      console.error(`FAIL ${slug}: ${e.message}`);
    }
  }
  console.log(failed ? `${failed} FAILED` : `all ${Object.keys(cases).length} answer types OK`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(`FAIL: ${e.message} (is the API up at ${base}?)`);
  process.exit(1);
});
