import type { MetadataRoute } from 'next';
import { el } from '@ai-tutor/i18n';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: el.appName,
    short_name: el.appName,
    description: el.tagline,
    lang: 'el',
    start_url: '/pinakas',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#2b3fe0',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
