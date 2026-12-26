import type { AnswerSpec } from '@ai-tutor/content-schema';

const mcq = (correct: number, ...options: string[]): AnswerSpec => ({
  kind: 'mcq',
  options,
  correct,
});
const num = (value: number): AnswerSpec => ({ kind: 'numeric', value, tolerance: 0.001 });

/** Dev-only battle questions: [chapter index, difficulty, prompt, answer, solution]. The real pool is written in the CMS. */
export const DEV_BATTLE: [0 | 1, number, string, AnswerSpec, string][] = [
  [
    0,
    3,
    'Υπολόγισε το $\\lim_{x \\to 1} \\dfrac{\\sqrt{x+3}-2}{x-1}$.',
    num(0.25),
    'Με τη συζυγή παράσταση: $\\dfrac{1}{\\sqrt{x+3}+2} \\to \\dfrac14$.',
  ],
  [
    0,
    3,
    'Ποιο είναι το $\\lim_{x \\to 0} \\dfrac{\\sin 3x}{\\sin 5x}$;',
    mcq(1, '$1$', '$\\dfrac35$', '$\\dfrac53$', '$0$'),
    '$\\dfrac{\\sin 3x}{3x} \\cdot \\dfrac{5x}{\\sin 5x} \\cdot \\dfrac35 \\to \\dfrac35$.',
  ],
  [
    0,
    4,
    'Ποιο είναι το $\\lim_{x \\to -\\infty} \\dfrac{\\sqrt{x^2+1}}{x}$;',
    mcq(2, '$1$', '$0$', '$-1$', '$-\\infty$'),
    'Για $x<0$ είναι $\\sqrt{x^2}=-x$, άρα το κλάσμα ισούται με $-\\sqrt{1+\\dfrac{1}{x^2}} \\to -1$.',
  ],
  [
    0,
    4,
    'Υπολόγισε το $\\lim_{x \\to +\\infty} \\left(\\sqrt{x^2+6x}-x\\right)$.',
    num(3),
    'Με τη συζυγή παράσταση: $\\dfrac{6x}{\\sqrt{x^2+6x}+x} \\to \\dfrac62 = 3$.',
  ],
  [
    0,
    3,
    'Για ποιο $a$ υπάρχει στο $\\mathbb{R}$ το $\\lim_{x \\to 1} \\dfrac{x^2+ax-3}{x-1}$;',
    num(2),
    'Ο αριθμητής πρέπει να μηδενίζεται στο $1$: $1+a-3=0$, άρα $a=2$.',
  ],
  [
    0,
    3,
    'Αν $f(x)=\\dfrac{1}{1-x}$, ποιος είναι ο τύπος της $f \\circ f$;',
    mcq(0, '$\\dfrac{x-1}{x}$', '$\\dfrac{x}{x-1}$', '$\\dfrac{1}{(1-x)^2}$', '$\\dfrac{1-x}{x}$'),
    '$\\dfrac{1}{1-\\frac{1}{1-x}} = \\dfrac{1-x}{-x} = \\dfrac{x-1}{x}$.',
  ],
  [
    0,
    3,
    'Αν $f(x)=x^3+x-1$, υπολόγισε το $f^{-1}(9)$.',
    num(2),
    'Η $f$ είναι γνησίως αύξουσα και $f(2)=8+2-1=9$, άρα $f^{-1}(9)=2$.',
  ],
  [
    0,
    4,
    'Υπολόγισε το $\\lim_{x \\to 0} \\dfrac{1-\\cos x}{x^2}$.',
    num(0.5),
    '$\\dfrac{\\sin^2 x}{x^2(1+\\cos x)} \\to \\dfrac12$.',
  ],
  [
    1,
    3,
    "Αν $f(x)=xe^x$, υπολόγισε το $f''(0)$.",
    num(2),
    "$f'(x)=(x+1)e^x$ και $f''(x)=(x+2)e^x$, άρα $f''(0)=2$.",
  ],
  [
    1,
    4,
    "Αν $f'(1)=3$, υπολόγισε το $\\lim_{h \\to 0} \\dfrac{f(1+h)-f(1-h)}{h}$.",
    num(6),
    "Προσθαφαιρούμε το $f(1)$: το όριο είναι $f'(1)+f'(1)=6$.",
  ],
  [
    1,
    3,
    'Πόσα τοπικά ακρότατα έχει η $f(x)=x^4-4x^3$;',
    num(1),
    "$f'(x)=4x^2(x-3)$ αλλάζει πρόσημο μόνο στο $3$. Στο $0$ δεν αλλάζει.",
  ],
  [
    1,
    4,
    'Υπολόγισε το $\\lim_{x \\to 0} \\dfrac{e^x-1-x}{x^2}$.',
    num(0.5),
    'Δύο φορές κανόνας de l’Hospital: $\\dfrac{e^x}{2} \\to \\dfrac12$.',
  ],
  [
    1,
    4,
    'Ποια είναι η πλάγια ασύμπτωτη της $f(x)=\\dfrac{x^2+1}{x-1}$ στο $+\\infty$;',
    mcq(3, '$y=x$', '$y=x-1$', '$y=x+2$', '$y=x+1$'),
    '$\\dfrac{x^2+1}{x-1} = x+1+\\dfrac{2}{x-1}$.',
  ],
  [
    1,
    3,
    'Σε ποιο $x$ έχει σημείο καμπής η $f(x)=xe^{-x}$;',
    num(2),
    "$f''(x)=(x-2)e^{-x}$, που αλλάζει πρόσημο στο $2$.",
  ],
  [
    1,
    3,
    'Ποια είναι η μέγιστη τιμή της $f(x)=\\dfrac{\\ln x}{x}$;',
    mcq(1, '$1$', '$\\dfrac1e$', '$e$', '$\\dfrac{1}{e^2}$'),
    "$f'(x)=\\dfrac{1-\\ln x}{x^2}$ μηδενίζεται στο $e$, με μέγιστο $f(e)=\\dfrac1e$.",
  ],
  [
    1,
    4,
    "Αν $f(x)=x^x$ με $x>0$, υπολόγισε το $f'(1)$.",
    num(1),
    "$f(x)=e^{x\\ln x}$, άρα $f'(x)=x^x(\\ln x+1)$ και $f'(1)=1$.",
  ],
];
