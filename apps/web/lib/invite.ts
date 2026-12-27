const KEY = 'invite';
const CODE = /^[0-9a-f]{12}$/;

/** On the sign-up page: keeps the code of the link until there is an account (Google sign-up leaves the site in between). */
export function keepInvite() {
  const code = new URLSearchParams(location.search).get('filos') ?? '';
  if (CODE.test(code)) localStorage.setItem(KEY, code);
  return CODE.test(localStorage.getItem(KEY) ?? '');
}

/** With a student signed in: hands the code over once. The API ignores it when the account is not new. */
export async function claimInvite() {
  const code = localStorage.getItem(KEY);
  if (!code) return;
  const r = await fetch('/api/progress/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  }).catch(() => null);
  if (r && r.status < 500) localStorage.removeItem(KEY);
}
