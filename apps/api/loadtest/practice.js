/* global __ENV, __VU, __ITER, open */
// k6 script: students practising, each on their own account with pauses to think. Run by .github/workflows/api-loadtest.yml.
import { check, sleep } from 'k6';
import http from 'k6/http';

const { cookies, exercises } = JSON.parse(open('./data.json'));
const VUS = Number(__ENV.VUS || 2000);
const API = __ENV.API || 'http://localhost:4000/api';

export const options = {
  scenarios: {
    practice: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: VUS },
        { duration: '90s', target: VUS },
        { duration: '5s', target: 0 },
      ],
    },
  },
  // The goals of sprint 10.
  thresholds: { http_req_duration: ['p(95)<300'], http_req_failed: ['rate<0.001'] },
  summaryTrendStats: ['med', 'p(95)', 'max'],
};
// One threshold per kind of request, so the report shows each on its own line.
const NAMES = [
  'home',
  'suggestions',
  'list',
  'search',
  'exercise',
  'check',
  'attempt',
  'me',
  'dashboard',
];
for (const n of NAMES) options.thresholds[`http_req_duration{name:${n}}`] = ['p(95)<300'];

const any = (list) => list[Math.floor(Math.random() * list.length)];

export default function () {
  // each virtual student goes through several accounts, as many different people would
  const cookie = cookies[(__VU * 7919 + __ITER) % cookies.length];
  const headers = { cookie, 'content-type': 'application/json' };
  const get = (name, path) =>
    check(http.get(API + path, { headers, tags: { name } }), { ok: (r) => r.status < 400 });
  const post = (name, path, body) =>
    check(http.post(API + path, JSON.stringify(body), { headers, tags: { name } }), {
      ok: (r) => r.status < 400,
    });
  const think = () => sleep(1 + Math.random() * 4);

  get('home', '/progress/next');
  get('suggestions', '/progress/suggestions');
  think();
  if (Math.random() < 0.3) get('search', `/search?q=${encodeURIComponent('παράγωγος')}`);
  else get('list', '/exercises?subject=math&limit=20');
  think();
  for (let i = 0; i < 3; i++) {
    const x = any(exercises);
    get('exercise', `/exercises/${x.id}`);
    think();
    post('check', '/practice/check', { exerciseId: x.id, answers: x.answers });
    post('attempt', '/practice/attempts', {
      ...{ idempotencyKey: `${__VU}-${__ITER}-${i}-${Date.now()}`, answers: x.answers },
      ...{ exerciseVersionId: x.version, timeSpentMs: 60000 },
    });
  }
  get('me', '/progress/me');
  get('dashboard', '/progress/dashboard?subject=1');
  think();
}
