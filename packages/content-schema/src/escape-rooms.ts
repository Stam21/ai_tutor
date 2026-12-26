import type { EscapePuzzle, EscapeRoomContent } from './escape.ts';

// The escape rooms, with their answers: for the game server only (the web app passes just title and story to the browser).
// shortcut: rooms live in code, move them to a table with a CMS editor when someone other than a developer writes them.

type Rule =
  ['first', string] | ['last', string] | ['next', string, string] | ['before', string, string];

/** The digits in the only order that all rules allow. Throws when the rules fit no order, or more than one. */
export function doorCode(puzzles: Pick<EscapePuzzle, 'id' | 'digit'>[], rules: Rule[]): string {
  const orders = (left: string[]): string[][] =>
    left.length
      ? left.flatMap((x) => orders(left.filter((y) => y !== x)).map((o) => [x, ...o]))
      : [[]];
  const fits = orders(puzzles.map((p) => p.id)).filter((o) =>
    rules.every(([kind, a, b]) => {
      const i = o.indexOf(a);
      if (kind === 'first') return i === 0;
      if (kind === 'last') return i === o.length - 1;
      return kind === 'next' ? o.indexOf(b!) === i + 1 : o.indexOf(b!) > i;
    }),
  );
  if (fits.length !== 1) throw new Error(`${fits.length} orders fit the door rules`);
  return fits[0].map((id) => puzzles.find((p) => p.id === id)!.digit).join('');
}

const TEXT = {
  first: (a: string) => `Το πρώτο ψηφίο του κωδικού είναι από το σημείο «${a}».`,
  last: (a: string) => `Το τελευταίο ψηφίο του κωδικού είναι από το σημείο «${a}».`,
  next: (a: string, b: string) =>
    `Αμέσως μετά το ψηφίο από το «${a}» μπαίνει το ψηφίο από το «${b}».`,
  before: (a: string, b: string) =>
    `Το ψηφίο από το «${a}» μπαίνει πριν από το ψηφίο από το «${b}», όχι απαραίτητα δίπλα του.`,
};

function room(r: EscapeRoomContent, rules: Rule[]): EscapeRoomContent {
  const code = doorCode(r.puzzles, rules);
  const title = (id: string) => r.puzzles.find((p) => p.id === id)!.title;
  const clues = rules.map(([kind, a, b]) => TEXT[kind](title(a), b ? title(b) : ''));
  const door: EscapePuzzle = {
    id: 'door',
    title: 'Πόρτα',
    object: 'door',
    needs: r.puzzles.map((p) => p.id),
    clues,
    question: `Βάλτε τα ${code.length} ψηφία στη σωστή σειρά. Γράψτε τον κωδικό χωρίς κενά.`,
    spec: { kind: 'fill_blank', blanks: [[code]] },
    hint: 'Ξεκινήστε από το πρώτο και το τελευταίο ψηφίο. Μετά δοκιμάστε πού χωράνε τα δύο που πάνε μαζί.',
    solution: [...clues, `Μόνο μία σειρά ταιριάζει σε όλα: ${code}.`],
  };
  return { ...r, puzzles: [...r.puzzles, door] };
}

export const ESCAPE_ROOMS: EscapeRoomContent[] = [
  room(
    {
      id: 'analysi',
      title: 'Το γραφείο του αναλυτή',
      subjects: 'Μαθηματικά',
      story:
        'Μια καθηγήτρια Ανάλυσης κλείδωσε το γραφείο της με πέντε προβλήματα. Μοίρασε τα δεδομένα σε διαφορετικά χαρτιά, ώστε κανείς να μην μπορεί να βγει μόνος του.',
      puzzles: [
        {
          id: 'orio',
          title: 'Πίνακας',
          object: 'board',
          needs: [],
          clues: [
            'Στον πίνακα γράφει $f(x)=\\dfrac{\\sqrt{x+a}-3}{x-5}$, για $x$ κοντά στο 5 με $x\\neq5$. Το $a$ είναι σταθερά.',
            'Κάτω από τον πίνακα γράφει: «Το $L=\\lim\\limits_{x\\to5}f(x)$ υπάρχει και είναι πραγματικός αριθμός».',
          ],
          question: 'Βρείτε το $\\dfrac1L$.',
          spec: { kind: 'numeric', value: 6, tolerance: 0.001 },
          hint: 'Ο παρονομαστής μηδενίζεται στο 5. Για να υπάρχει πεπερασμένο όριο, τι πρέπει να κάνει ο αριθμητής;',
          solution: [
            'Το όριο του αριθμητή πρέπει να είναι 0, άρα $\\sqrt{5+a}=3$ και $a=4$.',
            'Με τη συζυγή παράσταση: $f(x)=\\dfrac{1}{\\sqrt{x+4}+3}$, άρα $L=\\dfrac16$ και $\\dfrac1L=6$.',
          ],
          digit: 6,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'paragogos',
          title: 'Χρηματοκιβώτιο',
          object: 'chest',
          needs: [],
          clues: [
            'Για $x<2$ ισχύει $g(x)=x^2+\\kappa x$.',
            'Για $x\\geq2$ ισχύει $g(x)=3x+\\lambda$.',
            'Η $g$ είναι παραγωγίσιμη στο $x_0=2$.',
          ],
          question: 'Βρείτε το γινόμενο $\\kappa\\cdot\\lambda$.',
          spec: { kind: 'numeric', value: 4, tolerance: 0.001 },
          hint: 'Παραγωγίσιμη σημαίνει και συνεχής: έχετε δύο εξισώσεις, μία από τις πλευρικές παραγώγους και μία από τα πλευρικά όρια.',
          solution: [
            'Από τις πλευρικές παραγώγους: $4+\\kappa=3$, άρα $\\kappa=-1$.',
            'Από τη συνέχεια: $4+2\\kappa=6+\\lambda$, άρα $\\lambda=-4$ και $\\kappa\\lambda=4$.',
          ],
          digit: 4,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'akrotata',
          title: 'Ρολόι',
          object: 'clock',
          needs: ['orio'],
          clues: [
            'Πίσω από το ρολόι: $h(x)=x^3-3x^2-9x+k$, $x\\in\\mathbb{R}$.',
            'Στο καντράν: η $h$ έχει τοπικό μέγιστο ίσο με $7$.',
          ],
          question: 'Βρείτε το τοπικό ελάχιστο της $h$.',
          spec: { kind: 'numeric', value: -25, tolerance: 0.001 },
          hint: "Βρείτε πρώτα τις ρίζες της $h'$ και το πρόσημό της. Σε ποια ρίζα είναι το τοπικό μέγιστο;",
          solution: [
            "$h'(x)=3(x+1)(x-3)$: τοπικό μέγιστο στο $-1$ και τοπικό ελάχιστο στο $3$.",
            '$h(-1)=5+k=7$, άρα $k=2$. Τότε $h(3)=-27+2=-25$.',
          ],
          digit: 2,
          digitFrom: 'η σταθερά $k$',
        },
        {
          id: 'arxiki',
          title: 'Βιβλιοθήκη',
          object: 'shelf',
          needs: ['paragogos'],
          clues: [
            'Σε ένα βιβλίο: $f(x)=(x+1)e^x$, $x\\in\\mathbb{R}$.',
            'Σε έναν σελιδοδείκτη: η $F$ είναι αρχική της $f$ στο $\\mathbb{R}$ και $F(0)=9$.',
          ],
          question: 'Βρείτε την τιμή $F(1)-e$.',
          spec: { kind: 'numeric', value: 9, tolerance: 0.001 },
          hint: 'Ποιο γινόμενο έχει παράγωγο $(x+1)e^x$;',
          solution: ["$(xe^x)'=(x+1)e^x$, άρα $F(x)=xe^x+c$.", '$F(0)=c=9$, οπότε $F(1)-e=9$.'],
          digit: 9,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'emvadon',
          title: 'Χάρτης',
          object: 'map',
          needs: ['akrotata', 'arxiki'],
          clues: [
            'Το ένα μονοπάτι είναι η καμπύλη $y=6x^2-4x$.',
            'Το άλλο μονοπάτι είναι η ευθεία $y=2x$.',
          ],
          question: 'Πόσο είναι το εμβαδόν του χωρίου που κλείνουν τα δύο μονοπάτια;',
          spec: { kind: 'numeric', value: 1, tolerance: 0.001 },
          hint: 'Τα κοινά σημεία δίνουν τα όρια του ολοκληρώματος. Μετά ελέγξτε ποια γραμμή είναι πιο ψηλά.',
          solution: [
            '$6x^2-4x=2x$ για $x=0$ ή $x=1$. Στο $(0,1)$ η ευθεία είναι πιο ψηλά.',
            '$E=\\int_0^1(6x-6x^2)\\,dx=3-2=1$.',
          ],
          digit: 1,
          digitFrom: 'η απάντηση',
        },
      ],
    },
    [
      ['first', 'akrotata'],
      ['last', 'orio'],
      ['next', 'arxiki', 'emvadon'],
      ['before', 'paragogos', 'arxiki'],
    ],
  ),
  room(
    {
      id: 'ergastirio',
      title: 'Νύχτα στο εργαστήριο',
      subjects: 'Φυσική και Χημεία',
      story:
        'Μείνατε τελευταίοι στο εργαστήριο και η πόρτα κλείδωσε αυτόματα. Οι μετρήσεις του τελευταίου πειράματος δίνουν τον κωδικό, αλλά ο καθένας έχει ένα μέρος από τις σημειώσεις.',
      puzzles: [
        {
          id: 'ph',
          title: 'Πάγκος',
          object: 'bench',
          needs: [],
          clues: [
            'Φιάλη Α: $50\\ \\text{mL}$ διαλύματος $\\text{HCl}$ $0{,}02\\ \\text{M}$.',
            'Φιάλη Β: $50\\ \\text{mL}$ διαλύματος $\\text{NaOH}$ $0{,}01\\ \\text{M}$.',
            'Οδηγία: ανακατέψτε τις δύο φιάλες και προσθέστε νερό μέχρι τα $500\\ \\text{mL}$. Θερμοκρασία $25^\\circ\\text{C}$.',
          ],
          question: 'Ποιο είναι το pH του τελικού διαλύματος;',
          spec: { kind: 'numeric', value: 3, tolerance: 0.01 },
          hint: 'Υπολογίστε mol, όχι συγκεντρώσεις. Ποιο αντιδρών περισσεύει;',
          solution: [
            '$n_{\\text{HCl}}=10^{-3}$ mol και $n_{\\text{NaOH}}=5\\cdot10^{-4}$ mol, άρα περισσεύουν $5\\cdot10^{-4}$ mol $\\text{HCl}$.',
            '$[\\text{H}_3\\text{O}^+]=\\dfrac{5\\cdot10^{-4}}{0{,}5}=10^{-3}$ M, άρα pH $=3$.',
          ],
          digit: 3,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'talantosi',
          title: 'Εκκρεμές ρολόι',
          object: 'clock',
          needs: [],
          clues: [
            'Σώμα μάζας $m=2\\ \\text{kg}$ εκτελεί απλή αρμονική ταλάντωση με σταθερά επαναφοράς $D=50\\ \\text{N/m}$.',
            'Τη στιγμή που απέχει $0{,}6\\ \\text{m}$ από τη θέση ισορροπίας, η ταχύτητά του έχει μέτρο $4\\ \\text{m/s}$.',
          ],
          question: 'Πόσο είναι το μέτρο της μέγιστης ταχύτητας;',
          spec: { kind: 'numeric', value: 5, unit: 'm/s', tolerance: 0.01 },
          hint: 'Διατήρηση της ενέργειας της ταλάντωσης: $\\frac12mv^2+\\frac12Dx^2=\\frac12mv_{max}^2$.',
          solution: [
            '$E=\\frac12\\cdot2\\cdot16+\\frac12\\cdot50\\cdot0{,}36=16+9=25$ J.',
            '$\\frac12mv_{max}^2=25$, άρα $v_{max}=5$ m/s.',
          ],
          digit: 5,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'foto',
          title: 'Οθόνη',
          object: 'screen',
          needs: ['talantosi'],
          clues: [
            'Στο μέταλλο της καθόδου πέφτει φως με μήκος κύματος $200\\ \\text{nm}$. Δίνεται $hc=1240\\ \\text{eV}\\cdot\\text{nm}$.',
            'Το έργο εξαγωγής του μετάλλου είναι $4{,}2\\ \\text{eV}$.',
          ],
          question: 'Ποια τάση αποκοπής μηδενίζει το ρεύμα; (κατ’ απόλυτη τιμή)',
          spec: { kind: 'numeric', value: 2, unit: 'V', tolerance: 0.01 },
          hint: 'Βρείτε πρώτα την ενέργεια κάθε φωτονίου σε eV.',
          solution: [
            '$E=\\dfrac{hc}{\\lambda}=\\dfrac{1240}{200}=6{,}2$ eV.',
            '$K_{max}=6{,}2-4{,}2=2$ eV, άρα $|V_0|=2$ V.',
          ],
          digit: 2,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'isorropia',
          title: 'Ντουλάπι αντιδραστηρίων',
          object: 'chest',
          needs: ['ph'],
          clues: [
            'Σε δοχείο όγκου $0{,}5\\ \\text{L}$ μπήκε $1\\ \\text{mol}$ $\\text{N}_2\\text{O}_4$ και αποκαταστάθηκε η ισορροπία $\\text{N}_2\\text{O}_4(g)\\rightleftharpoons2\\text{NO}_2(g)$.',
            'Στην ισορροπία έχει διασπαστεί το $50\\%$ της αρχικής ποσότητας.',
          ],
          question: 'Ποια είναι η αριθμητική τιμή της $K_c$;',
          spec: { kind: 'numeric', value: 4, tolerance: 0.01 },
          hint: 'Κάντε πίνακα αρχικά, μεταβολή, ισορροπία σε mol. Μην ξεχάσετε να διαιρέσετε με τον όγκο.',
          solution: [
            'Στην ισορροπία: $0{,}5$ mol $\\text{N}_2\\text{O}_4$ και $1$ mol $\\text{NO}_2$, άρα συγκεντρώσεις $1$ M και $2$ M.',
            '$K_c=\\dfrac{2^2}{1}=4$.',
          ],
          digit: 4,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'epagogi',
          title: 'Πίνακας ρεύματος',
          object: 'board',
          needs: ['foto', 'isorropia'],
          clues: [
            'Αγωγός μήκους $1\\ \\text{m}$ ολισθαίνει χωρίς τριβές με σταθερή ταχύτητα $6\\ \\text{m/s}$, κάθετα σε δύο παράλληλους οδηγούς.',
            'Το μαγνητικό πεδίο είναι ομογενές, κάθετο στο επίπεδο των οδηγών, με $B=0{,}5\\ \\text{T}$.',
            'Η συνολική αντίσταση του κυκλώματος είναι $1{,}5\\ \\Omega$.',
          ],
          question: 'Πόση εξωτερική δύναμη κρατά σταθερή την ταχύτητα;',
          spec: { kind: 'numeric', value: 1, unit: 'N', tolerance: 0.01 },
          hint: 'Σταθερή ταχύτητα σημαίνει $\\Sigma F=0$. Ποια δύναμη αντιστέκεται στην κίνηση;',
          solution: [
            '$\\mathcal{E}=Bv\\ell=3$ V και $I=\\dfrac{3}{1{,}5}=2$ A.',
            '$F=F_L=BI\\ell=0{,}5\\cdot2\\cdot1=1$ N.',
          ],
          digit: 1,
          digitFrom: 'η απάντηση',
        },
      ],
    },
    [
      ['first', 'isorropia'],
      ['next', 'talantosi', 'ph'],
      ['last', 'foto'],
      ['before', 'ph', 'epagogi'],
    ],
  ),
  room(
    {
      id: 'arxeio',
      title: 'Το κλειστό αρχείο',
      subjects: 'Αρχαία, Λατινικά και Ιστορία',
      story:
        'Ψάχνετε έναν χαμένο φάκελο στο υπόγειο ενός παλιού αρχείου. Ο αρχειοφύλακας άφησε οδηγίες σε τρεις γλώσσες και κανένα χαρτί δεν λέει όλη την αλήθεια.',
      puzzles: [
        {
          id: 'etos',
          title: 'Χρονολόγιο',
          object: 'board',
          needs: [],
          clues: [
            'Το πρώτο έτος: αναγνωρίζεται η αρχή της δεδηλωμένης στον λόγο του θρόνου.',
            'Το δεύτερο έτος: γίνεται το στρατιωτικό κίνημα στο Γουδί.',
          ],
          question: 'Πόσα χρόνια χωρίζουν τα δύο γεγονότα;',
          spec: { kind: 'numeric', value: 34, tolerance: 0 },
          hint: 'Το πρώτο γεγονός είναι στη δεκαετία του 1870. Το δεύτερο είναι έναν χρόνο πριν έρθει ο Βενιζέλος στην κυβέρνηση.',
          solution: ['Αρχή της δεδηλωμένης: 1875. Κίνημα στο Γουδί: 1909.', '$1909-1875=34$.'],
          digit: 4,
          digitFrom: 'το τελευταίο ψηφίο της απάντησης',
        },
        {
          id: 'rima',
          title: 'Ράφι παπύρων',
          object: 'shelf',
          needs: [],
          clues: [
            'Το ρήμα είναι το «λύω».',
            'Οριστική αορίστου, παθητική φωνή.',
            'Γ΄ πληθυντικό πρόσωπο.',
          ],
          question: 'Γράψτε τον τύπο της αρχαίας ελληνικής που ζητά το ράφι. Οι τόνοι δεν μετράνε.',
          spec: { kind: 'fill_blank', blanks: [['ἐλύθησαν']] },
          hint: 'Ο παθητικός αόριστος α΄ έχει χρονικό πρόσφυμα -θη- και, στην οριστική, αύξηση.',
          solution: [
            'Αύξηση ἐ-, θέμα λυ-, πρόσφυμα -θη-, κατάληξη -σαν.',
            'Ο τύπος είναι ἐλύθησαν, με 8 γράμματα.',
          ],
          digit: 8,
          digitFrom: 'πόσα γράμματα έχει ο τύπος',
        },
        {
          id: 'latinika',
          title: 'Σεντούκι',
          object: 'chest',
          needs: ['rima'],
          clues: [
            'Στο καπάκι: laudo, laudavi, laudatum, laudare.',
            'Στην κλειδαριά: υποτακτική υπερσυντελίκου, ενεργητική φωνή.',
            'Στη βάση: β΄ ενικό πρόσωπο.',
          ],
          question: 'Γράψτε τον λατινικό τύπο.',
          spec: { kind: 'fill_blank', blanks: [['laudavisses']] },
          hint: 'Η υποτακτική υπερσυντελίκου σχηματίζεται από το θέμα του παρακειμένου και το -issem, -isses, -isset.',
          solution: [
            'Θέμα παρακειμένου: laudav-. Κατάληξη: -isses.',
            'Ο τύπος είναι laudavisses. Από αυτόν μένουν 7 γράμματα χωρίς την κατάληξη -sses.',
          ],
          digit: 7,
          digitFrom: 'πόσα γράμματα μένουν αν σβήσετε το -sses',
        },
        {
          id: 'seira',
          title: 'Χάρτης',
          object: 'map',
          needs: ['etos'],
          clues: [
            'Α. Επανάσταση στο Θέρισο. Β. Άφιξη του πρίγκιπα Γεωργίου στην Κρήτη.',
            'Γ. Σύμβαση ανταλλαγής πληθυσμών στη Λοζάνη. Δ. Κίνημα στο Γουδί.',
          ],
          question: 'Ποια είναι η χρονολογική σειρά των τεσσάρων γεγονότων;',
          spec: {
            kind: 'mcq',
            options: ['Α, Β, Δ, Γ', 'Β, Α, Δ, Γ', 'Β, Δ, Α, Γ', 'Δ, Β, Α, Γ'],
            correct: 1,
          },
          hint: 'Ο πρίγκιπας Γεώργιος ήταν ήδη ύπατος αρμοστής όταν ξέσπασε η επανάσταση στο Θέρισο.',
          solution: ['Β: 1898, Α: 1905, Δ: 1909, Γ: 1923.', 'Το κίνημα στο Γουδί (Δ) είναι τρίτο.'],
          digit: 3,
          digitFrom: 'η θέση του Δ στη σειρά',
        },
        {
          id: 'metoxi',
          title: 'Οθόνη μικροφίλμ',
          object: 'screen',
          needs: ['latinika', 'seira'],
          clues: [
            'Η πρόταση: «Ὁ στρατηγός, βουλόμενος νικῆσαι, τῶν πολεμίων φυγόντων εἰς τὴν πόλιν εἰσῆλθεν.»',
            'Η οθόνη ζητά τη μετοχή που έχει δικό της υποκείμενο, διαφορετικό από το υποκείμενο του ρήματος.',
          ],
          question: 'Τι είδους είναι η μετοχή που ζητά η οθόνη;',
          spec: {
            kind: 'mcq',
            options: [
              'Συνημμένη αιτιολογική',
              'Επιθετική',
              'Χρονική, γενική απόλυτη',
              'Κατηγορηματική',
            ],
            correct: 2,
          },
          hint: 'Βρείτε το υποκείμενο κάθε μετοχής και συγκρίνετέ το με το «ὁ στρατηγός».',
          solution: [
            'Η μετοχή «βουλόμενος» έχει υποκείμενο το «ὁ στρατηγός», άρα είναι συνημμένη.',
            'Η μετοχή «φυγόντων» έχει υποκείμενο το «τῶν πολεμίων» και δηλώνει χρόνο: γενική απόλυτη.',
          ],
          digit: 2,
          digitFrom: 'πόσες μετοχές έχει η πρόταση',
        },
      ],
    },
    [
      ['first', 'rima'],
      ['next', 'etos', 'metoxi'],
      ['last', 'latinika'],
      ['before', 'metoxi', 'seira'],
    ],
  ),
  room(
    {
      id: 'kentro',
      title: 'Κέντρο δεδομένων',
      subjects: 'Οικονομία και Πληροφορική',
      story:
        'Μια εταιρεία έχασε τον έλεγχο του κέντρου δεδομένων της. Τα στοιχεία της αγοράς και ο κώδικας που τρέχει στους υπολογιστές κρύβουν τον κωδικό της εξόδου.',
      puzzles: [
        {
          id: 'agora',
          title: 'Πίνακας τιμών',
          object: 'board',
          needs: [],
          clues: [
            'Η συνάρτηση ζήτησης είναι $Q_D=100-10P$.',
            'Η συνάρτηση προσφοράς είναι $Q_S=15+15P$, αλλά αυτή ίσχυε πριν από την αύξηση του κόστους.',
            'Μετά την αύξηση του κόστους, η προσφερόμενη ποσότητα είναι μικρότερη κατά $15$ μονάδες σε κάθε τιμή.',
          ],
          question: 'Ποια είναι η νέα τιμή ισορροπίας;',
          spec: { kind: 'numeric', value: 4, tolerance: 0.01 },
          hint: 'Γράψτε πρώτα τη νέα συνάρτηση προσφοράς και μετά εξισώστε τη με τη ζήτηση.',
          solution: ["Νέα προσφορά: $Q_S'=15P$.", '$100-10P=15P$, άρα $P=4$.'],
          digit: 4,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'vroxos',
          title: 'Οθόνη',
          object: 'screen',
          needs: [],
          clues: [
            'Πριν από τον βρόχο: Σ ← 0 και Κ ← 1.',
            'Ο βρόχος: Όσο Κ < 20 επανάλαβε, Σ ← Σ + 1, Κ ← Κ * 2, Τέλος_επανάληψης.',
          ],
          question: 'Ποια τιμή έχει η μεταβλητή Κ μετά το τέλος του βρόχου;',
          spec: { kind: 'numeric', value: 32, tolerance: 0 },
          hint: 'Κάντε πίνακα τιμών για το Κ και το Σ. Ο έλεγχος γίνεται πριν από κάθε επανάληψη.',
          solution: [
            'Κ: 1, 2, 4, 8, 16, 32. Για Κ = 32 η συνθήκη είναι ψευδής.',
            'Έγιναν 5 επαναλήψεις, άρα Σ = 5.',
          ],
          digit: 5,
          digitFrom: 'η τελική τιμή του Σ',
        },
        {
          id: 'elastikotita',
          title: 'Αρχείο πωλήσεων',
          object: 'shelf',
          needs: ['agora'],
          clues: [
            'Όταν η τιμή ήταν $10$ ευρώ, πουλήθηκαν $200$ τεμάχια.',
            'Όταν η τιμή έγινε $12$ ευρώ, πουλήθηκαν $160$ τεμάχια. Το εισόδημα δεν άλλαξε.',
          ],
          question:
            'Πόση είναι η ελαστικότητα ζήτησης ως προς την τιμή, όταν η τιμή αυξάνεται από 10 σε 12;',
          spec: { kind: 'numeric', value: -1, tolerance: 0.01 },
          hint: 'Ποσοστιαία μεταβολή της ποσότητας προς ποσοστιαία μεταβολή της τιμής, με βάση τις αρχικές τιμές.',
          solution: [
            '$E_D=\\dfrac{\\Delta Q}{\\Delta P}\\cdot\\dfrac{P_1}{Q_1}=\\dfrac{-40}{2}\\cdot\\dfrac{10}{200}$.',
            '$E_D=-1$.',
          ],
          digit: 1,
          digitFrom: 'η απόλυτη τιμή της απάντησης',
        },
        {
          id: 'taxinomisi',
          title: 'Διακομιστής',
          object: 'chest',
          needs: ['vroxos'],
          clues: [
            'Στη μνήμη υπάρχει ο πίνακας Α = [8, 3, 9, 1, 5].',
            'Τρέχει ταξινόμηση ευθείας ανταλλαγής (φυσαλίδα) σε αύξουσα σειρά.',
          ],
          question: 'Πόσες αντιμεταθέσεις γίνονται συνολικά μέχρι να ταξινομηθεί ο πίνακας;',
          spec: { kind: 'numeric', value: 6, tolerance: 0 },
          hint: 'Κάθε αντιμετάθεση διορθώνει ένα ζευγάρι που είναι σε λάθος σειρά. Μετρήστε αυτά τα ζευγάρια.',
          solution: [
            'Ζευγάρια σε λάθος σειρά: (8,3), (8,1), (8,5), (3,1), (9,1), (9,5).',
            'Άρα γίνονται 6 αντιμεταθέσεις.',
          ],
          digit: 6,
          digitFrom: 'η απάντηση',
        },
        {
          id: 'kostos',
          title: 'Λογιστικό βιβλίο',
          object: 'map',
          needs: ['elastikotita', 'taxinomisi'],
          clues: [
            'Για $Q=10$ το συνολικό κόστος είναι $500$ ευρώ. Για $Q=12$ είναι $560$ ευρώ.',
            'Το σταθερό κόστος είναι $224$ ευρώ.',
          ],
          question:
            'Πόσο μεγαλύτερο είναι το οριακό κόστος, όταν η παραγωγή αυξάνεται από 10 σε 12, από το μέσο μεταβλητό κόστος για 12 μονάδες;',
          spec: { kind: 'numeric', value: 2, unit: '€', tolerance: 0.01 },
          hint: 'Το μεταβλητό κόστος είναι συνολικό μείον σταθερό.',
          solution: [
            '$MC=\\dfrac{560-500}{12-10}=30$.',
            '$AVC=\\dfrac{560-224}{12}=28$, άρα η διαφορά είναι $2$ ευρώ.',
          ],
          digit: 2,
          digitFrom: 'η απάντηση',
        },
      ],
    },
    [
      ['first', 'vroxos'],
      ['last', 'agora'],
      ['next', 'kostos', 'taxinomisi'],
      ['before', 'elastikotita', 'kostos'],
    ],
  ),
];
