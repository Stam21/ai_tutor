import type { AnswerSpec } from '@ai-tutor/content-schema';

const mcq = (correct: number, ...options: string[]): AnswerSpec => ({
  kind: 'mcq',
  options,
  correct,
});
const tf = (correct: boolean): AnswerSpec => ({ kind: 'true_false', correct });
const num = (value: number): AnswerSpec => ({ kind: 'numeric', value, tolerance: 0.001 });
const blank = (...accepted: string[]): AnswerSpec => ({ kind: 'fill_blank', blanks: [accepted] });

/** Dev-only battle questions: [chapter index, difficulty, prompt, answer, solution]. The real pool is written in the CMS. */
export const DEV_BATTLE: [0 | 1, number, string, AnswerSpec, string][] = [
  [0, 1, 'Υπολόγισε το $\\lim_{x \\to 2} (3x-1)$.', num(5), 'Αντικατάσταση: $3 \\cdot 2 - 1 = 5$.'],
  [
    0,
    2,
    'Υπολόγισε το $\\lim_{x \\to 1} \\dfrac{x^2-1}{x-1}$.',
    num(2),
    '$\\dfrac{(x-1)(x+1)}{x-1} = x+1 \\to 2$.',
  ],
  [
    0,
    2,
    'Ποιο είναι το $\\lim_{x \\to 0} \\dfrac{\\sin x}{x}$;',
    mcq(1, '$0$', '$1$', '$+\\infty$', 'δεν υπάρχει'),
    'Βασικό τριγωνομετρικό όριο: ισούται με $1$.',
  ],
  [
    0,
    1,
    'Κάθε πολυωνυμική συνάρτηση είναι συνεχής στο $\\mathbb{R}$.',
    tf(true),
    'Τα πολυώνυμα είναι συνεχή σε όλο το $\\mathbb{R}$.',
  ],
  [
    0,
    3,
    'Αν υπάρχει το $\\lim_{x \\to x_0} f(x)$, τότε η $f$ είναι συνεχής στο $x_0$.',
    tf(false),
    'Πρέπει επιπλέον το όριο να ισούται με $f(x_0)$.',
  ],
  [
    0,
    3,
    'Ποιο είναι το $\\lim_{x \\to +\\infty} \\dfrac{2x^2+1}{x^2-3}$;',
    mcq(2, '$0$', '$1$', '$2$', '$+\\infty$'),
    'Λόγος μεγιστοβάθμιων όρων: $\\dfrac{2x^2}{x^2} = 2$.',
  ],
  [
    0,
    4,
    'Αν $f$ συνεχής στο $[1,2]$ με $f(1) \\cdot f(2) < 0$, η $f$ έχει ρίζα στο $(1,2)$. Ποιο θεώρημα το εξασφαλίζει;',
    mcq(0, 'Bolzano', 'Rolle', 'Fermat', 'Μέσης Τιμής'),
    'Είναι ακριβώς οι υποθέσεις του θεωρήματος Bolzano.',
  ],
  [
    0,
    3,
    'Για ποια τιμή του $a$ είναι συνεχής στο $0$ η $f(x)=x+a$ για $x<0$, $f(x)=\\cos x$ για $x \\ge 0$;',
    num(1),
    'Πρέπει $a = \\cos 0 = 1$.',
  ],
  [1, 1, "Αν $f(x)=x^3$, υπολόγισε το $f'(2)$.", num(12), "$f'(x)=3x^2$, άρα $f'(2)=12$."],
  [
    1,
    1,
    'Ποια είναι η παράγωγος της $\\sin x$;',
    mcq(0, '$\\cos x$', '$-\\cos x$', '$-\\sin x$', '$\\tan x$'),
    "$(\\sin x)' = \\cos x$.",
  ],
  [
    1,
    2,
    'Ποια είναι η παράγωγος της $\\ln x$ για $x>0$;',
    mcq(3, '$x$', '$e^x$', '$\\ln x$', '$\\dfrac{1}{x}$'),
    "$(\\ln x)' = \\dfrac{1}{x}$.",
  ],
  [
    1,
    2,
    'Αν η $f$ είναι παραγωγίσιμη στο $x_0$, τότε είναι και συνεχής στο $x_0$.',
    tf(true),
    'Η παραγωγισιμότητα συνεπάγεται τη συνέχεια.',
  ],
  [
    1,
    3,
    "Αν $f'(x_0)=0$, τότε η $f$ έχει οπωσδήποτε τοπικό ακρότατο στο $x_0$.",
    tf(false),
    'Αντιπαράδειγμα: $f(x)=x^3$ στο $0$.',
  ],
  [
    1,
    3,
    'Σε ποιο $x$ έχει ελάχιστο η $f(x)=x^2-6x+1$;',
    num(3),
    "$f'(x)=2x-6=0$ για $x=3$, και η $f$ είναι κυρτή.",
  ],
  [
    1,
    2,
    'Συμπλήρωσε: η παράγωγος του $e^x$ είναι ___.',
    blank('e^x', 'e^{x}', 'εαυτός της', 'το ίδιο'),
    "$(e^x)' = e^x$.",
  ],
  [
    1,
    4,
    'Ποια είναι η κλίση της εφαπτομένης της $f(x)=\\sqrt{x}$ στο $x=4$;',
    num(0.25),
    "$f'(x)=\\dfrac{1}{2\\sqrt{x}}$, άρα $f'(4)=\\dfrac14$.",
  ],
];
