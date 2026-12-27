import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

/** Search engines see the exercises only. Without WEB_URL (staging, tests) they are asked to stay away. */
export default function robots(): MetadataRoute.Robots {
  const web = process.env.WEB_URL;
  if (!web) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*',
      disallow: [
        '/api/',
        '/agora/mou',
        '/cms',
        '/didasko/proion',
        '/goneis',
        '/koinotita',
        '/logariasmos',
        '/pinakas',
      ],
    },
    sitemap: new URL('/sitemap.xml', web).href,
  };
}
