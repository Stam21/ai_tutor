import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/identity/schema.ts',
    './src/curriculum/schema.ts',
    './src/content/schema.ts',
    './src/practice/schema.ts',
    './src/progress/schema.ts',
    './src/marketplace/schema.ts',
    './src/events/schema.ts',
    './src/games/schema.ts',
    './src/community/schema.ts',
    './src/tutor/schema.ts',
  ],
  out: './drizzle',
  schemaFilter: [
    'identity',
    'curriculum',
    'content',
    'practice',
    'progress',
    'marketplace',
    'events',
    'games',
    'community',
    'tutor',
  ],
});
