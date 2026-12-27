const n = (x: number) => x.toLocaleString('el-GR');
const students = (x: number) => (x === 1 ? '1 μαθητής' : `${n(x)} μαθητές`);

/** Texts of the numbers page for administrators (apps/api/src/insights). */
export const numbers = {
  title: 'Αριθμοί',
  intro:
    'Σύνολα μόνο, ποτέ ένας μαθητής. Ενεργός είναι όποιος έλυσε άσκηση, έπαιξε μονομαχία ή απόδραση.',
  forbidden: 'Η σελίδα είναι για διαχειριστές.',
  period: 'Περίοδος',
  days: { 30: '30 ημέρες', 90: '90 ημέρες', 365: '12 μήνες' } as Record<number, string>,
  n,
  students,
  tiles: {
    active: 'Ενεργοί μαθητές',
    joined: 'Νέοι μαθητές',
    subscribers: 'Με συνδρομή σήμερα',
    sales: 'Πωλήσεις στην Αγορά',
    salesNote: (sales: number, fee: string, refunds: number) =>
      `${sales === 1 ? '1 πώληση' : `${n(sales)} πωλήσεις`}, μερίδιό μας ${fee}, επιστροφές ${n(refunds)}`,
  },
  funnel: {
    title: 'Πόσο προχωρούν οι νέοι μαθητές',
    steps: {
      joined: 'Γράφτηκαν',
      ready: 'Ολοκλήρωσαν την εγγραφή',
      tried: 'Έλυσαν κάτι',
      returned: 'Γύρισαν άλλη μέρα',
      regular: 'Ήρθαν 5 μέρες ή περισσότερες',
      paid: 'Πήραν συνδρομή',
    },
  },
  kept: {
    title: 'Πόσοι μένουν',
    intro: 'Μερίδιο όσων ήταν ξανά ενεργοί τόσες μέρες μετά την εγγραφή ή αργότερα.',
    day: (d: number) => (d === 1 ? 'Μετά από 1 ημέρα' : `Μετά από ${d} ημέρες`),
    of: (kept: number, of: number) => `${n(kept)} από ${students(of)}`,
    none: 'Κανένας δεν έχει γραφτεί τόσο νωρίς.',
  },
  features: {
    title: 'Τι χρησιμοποιούν',
    intro: 'Μαθητές που χρησιμοποίησαν το καθένα έστω μία φορά.',
    none: 'Καμία χρήση σε αυτή την περίοδο.',
    names: {
      practice: 'Λυσάρι',
      battles: 'Μονομαχίες',
      escape: 'Αποδράσεις',
      community: 'Κοινότητα',
      explanations: 'Εξηγήσεις με ΤΝ',
      market: 'Αγορά',
    } as Record<string, string>,
  },
  months: {
    title: 'Οι τελευταίοι 12 μήνες',
    active: 'Ενεργοί μαθητές ανά μήνα',
    sales: 'Πωλήσεις της Αγοράς ανά μήνα',
    month: 'Μήνας',
    exercises: 'Προσπάθειες',
    table: 'Δες τους αριθμούς σε πίνακα',
  },
  test: {
    title: 'Δοκιμή: προτάσεις στην αρχική',
    intro: 'Οι μισοί μαθητές τις βλέπουν. Προσπάθειες ανά ενεργό μαθητή στην περίοδο:',
    withIt: 'Με προτάσεις',
    without: 'Χωρίς προτάσεις',
    sure: 'Η διαφορά είναι μεγαλύτερη από όση δίνει η τύχη.',
    unsure: 'Η διαφορά μπορεί να είναι τυχαία. Περίμενε περισσότερους μαθητές.',
  },
};
