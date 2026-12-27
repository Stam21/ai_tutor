export const dynamic = 'force-dynamic';

/** Also at /.well-known/security.txt (next.config.ts): where to report a security hole (RFC 9116). */
export function GET() {
  const { CONTACT_EMAIL: mail, WEB_URL: web } = process.env;
  if (!mail) return new Response(null, { status: 404 });
  const lines = [
    `Contact: mailto:${mail}`,
    `Expires: ${new Date(Date.now() + 180 * 864e5).toISOString()}`,
    'Preferred-Languages: el, en',
    ...(web ? [`Canonical: ${new URL('/.well-known/security.txt', web)}`] : []),
  ];
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
