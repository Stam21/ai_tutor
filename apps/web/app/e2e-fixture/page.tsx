import { notFound } from 'next/navigation';
import { ExerciseRenderer } from '../exercise-renderer';

// Test-only: 404 unless the e2e server sets E2E_FIXTURES=1.
export const dynamic = 'force-dynamic';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export default function Page() {
  if (process.env.E2E_FIXTURES !== '1') notFound();
  return (
    <main id="main">
      <ExerciseRenderer
        mediaUrl={(id) => (id === 'bad' ? '/api/media/missing-e2e' : PNG)}
        body={{
          blocks: [
            {
              type: 'text',
              markdown: 'Inline $x^2$ and\n\n$$\\frac{a}{b}=\\sqrt{2}$$\n\nbroken $\\frac{$ here.',
            },
            { type: 'image', mediaId: 'ok', alt: 'Good image alt' },
            { type: 'image', mediaId: 'bad', alt: 'Broken image alt' },
            { type: 'table', header: ['$a$', 'b'], rows: [['1', '$\\frac{$']] },
            { type: 'part', label: 'a', prompt: 'Find $x$', answerRef: 'a1' },
            { type: 'graph', config: { alt: 'Graph of a parabola', caption: 'Figure 1' } },
            { type: 'code', language: 'python', source: 'print(1)' },
          ],
        }}
      />
    </main>
  );
}
