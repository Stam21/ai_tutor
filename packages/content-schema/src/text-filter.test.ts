import { describe, expect, it } from 'vitest';
import { ESCAPE_DRAFTS } from './escape-rooms';
import { checkText } from './text-filter';

const verdict = (s: string) => checkText(s).verdict;

describe('checkText', () => {
  it.each([
    ['πάρε με στο 6912345678', 'phone'],
    ['69 12 34 56 78 το κινητό μου', 'phone'],
    ['+30 691-234-5678', 'phone'],
    ['έξι εννέα ένα δύο τρία τέσσερα πέντε έξι επτά οκτώ', 'phone'],
    ['τηλέφωνο: 2101234567', 'phone'],
    ['γράψε μου maria.k@example.com', 'email'],
    ['maria παπάκι gmail τελεία com', 'email'],
    ['Είσαι μαλάκας', 'insult'],
    ['είσαι ΜΑΛΑΚΑΣ', 'insult'],
    ['re malaka ti les', 'insult'],
    ['m a l a k a', 'insult'],
    ['μ.α.λ.α.κ.α', 'insult'],
    ['μαλαααάκα', 'insult'],
    ['ma1aka', 'insult'],
    ['gamhmene', 'insult'],
    ['άντε γαμήσου', 'insult'],
    ['ante gamisou', 'insult'],
    ['πουτάνα', 'insult'],
    ['poytana', 'insult'],
    ['ｍａｌａｋａ', 'insult'],
    ['μα\u200bλά\u200bκα', 'insult'],
    ['μαλακίες λες', 'insult'],
  ])('blocks "%s"', (s, reason) => {
    expect(checkText(s)).toMatchObject({ verdict: 'block' });
    expect(checkText(s).reasons).toContain(reason);
  });

  it.each([
    ['είσαι ηλίθιος', 'rude'],
    ['eisai ilithios', 'rude'],
    ['στείλε μου στο insta', 'handle'],
    ['με λένε @maria_k7 εκεί', 'handle'],
    ['δες https://example.com/x', 'link'],
    ['μπες στο discord.gg/abc', 'link'],
    ['δεν αντέχω, θέλω να πεθάνω', 'distress'],
  ])('holds "%s"', (s, reason) => {
    expect(verdict(s)).toBe('hold');
    expect(checkText(s).reasons).toContain(reason);
  });

  it.each([
    'Τα αλκάλια είναι μαλακά μέταλλα και το νερό είναι μαλακό.',
    'Ο γάμος του Φίγκαρο και η ακτινοβολία γάμμα.',
    'Ο Αρχιμήδης και η αρχή της άνωσης, η κατάσταση ισορροπίας.',
    'Τα κολλοειδή και το κώλυμα, η κωλυσιεργία.',
    'Puella rosam amat. Caesar pontem munivit et putant milites.',
    'Ο μεγαλύτερος int είναι 2147483647 και το 2^{31}=2147483648.',
    'Αν $f(x)=x^2-6x+9$ τότε $\\int_0^3 f(x)dx = 9$.',
    'Δεν καταλαβαίνω το βήμα 3 εδώ, γιατί παίρνουμε παράγωγο;',
    'Den katalaveno to vima 3, giati pernoume paragogo?',
    'Δες το βιβλίο στο https://ebooks.edu.gr/ebooks/',
    'Η κλάση έχει τη μέθοδο a.get και το αρχείο data.csv.',
    'Ο Κοραής αυτοεξορίστηκε. Η Μήδεια σκότωσε τα παιδιά της.',
    'Στα 1821, 1822, 1823 και 1824 έγιναν τέσσερις εκστρατείες.',
    'Η τάση είναι 220 V και η συχνότητα 50 Hz, άρα 6 9 ή 12.',
    'Η επιλογή διαγονιδιακών ζώων.',
    'Πάμε για διάβασμα; Καλή επιτυχία σε όλους!',
  ])('lets "%s" through', (s) => expect(checkText(s)).toEqual({ verdict: 'ok', reasons: [] }));

  it('has no objection to our own texts', () => {
    for (const { draft } of ESCAPE_DRAFTS)
      expect(checkText(JSON.stringify(draft).replace(/\\n/g, ' ')), draft.title).toEqual({
        verdict: 'ok',
        reasons: [],
      });
  });
});
