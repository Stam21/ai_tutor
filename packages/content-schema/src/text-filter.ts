/**
 * First check of everything students write to each other: posts, messages, nicknames, escape-room chat.
 * `block` is never published, `hold` waits for a moderator. Greek, Greeklish and simple disguises are covered.
 * shortcut: word lists miss new slang and insults without bad words, add an ML moderation API behind `checkText` when one is chosen.
 */
export type TextReason = 'phone' | 'email' | 'insult' | 'rude' | 'handle' | 'link' | 'distress';
export type TextVerdict = { verdict: 'ok' | 'hold' | 'block'; reasons: TextReason[] };
const BLOCKS: TextReason[] = ['phone', 'email', 'insult'];

const plain = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ').normalize('NFC');

// How each sound may be typed. Longer keys first: a stem is read left to right.
const SOUNDS: [string, string][] = [
  ['ου', 'ου|ou|oy'],
  ['μπ', 'μπ|mp|b'],
  ['ντ', 'ντ|nt|d'],
  ['αι', 'αι|ai|ε|e'],
  ['α', 'α|a|4|@'],
  ['β', 'β|v|b'],
  ['γ', 'γ|g'],
  ['δ', 'δ|d'],
  ['ε', 'ε|e|3|αι|ai'],
  ['ζ', 'ζ|z'],
  ['θ', 'θ|th|8'],
  ['ι', 'ει|οι|ι|η|υ|ei|oi|i|h|y|u|1'], // stands for every i sound
  ['κ', 'κ|k|c'],
  ['λ', 'λ|l|1'],
  ['μ', 'μ|m'],
  ['ν', 'ν|n'],
  ['ξ', 'ξ|ks|x|3'],
  ['ο', 'ο|ω|o|w|0'],
  ['π', 'π|p'],
  ['ρ', 'ρ|r'],
  ['σ', 'σ|s|5|\\$'],
  ['τ', 'τ|t|7'],
  ['φ', 'φ|f|ph'],
  ['χ', 'χ|x|h|ch|kh'],
];
/** `#` ends the word; without it any ending counts. Letters may be repeated or split by dots, stars and dashes. */
function stem(s: string) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const [key, forms] = SOUNDS.find(([k]) => s.startsWith(k, i)) ?? [s[i], s[i]];
    out += s[i] === '#' ? '(?![\\p{L}\\d])' : `(?:${forms})+[.*_\\-]*`;
    i += key.length;
  }
  return out;
}
const words = (stems: string) =>
  new RegExp(`(?<![\\p{L}\\d])(?:${stems.trim().split(/\s+/).map(stem).join('|')})`, 'u');

const INSULT = words(
  `μαλακα μαλακεσ# μαλακι μαλακισ μαλακοπιτ πουταν πουτσ μουνι# μουνια# μουναρ μουνοπαν μουνοσκιλ
   γαμο# γαμισ γαμιε γαμιμεν γαμιολ γαμοτο ξεγαμ καριολ αρχιδι αρχιδα πουστι πουσταρ κολοπεδ κολοπαιδ
   κολοτριπ κολοφαρδ σκατα# σκατο σκατιασ τσουτσουν καβλ παλιοπουταν ψολι ψολα
   fuck fucking motherfuck bitch nigger nigga fagot whore slut cunt ashole`,
);
const RUDE = words(
  `ιλιθι βλακασ# βλακα# βλακεσ# κρετιν καθιστεριμεν ρουφιαν τσουλα# ξεφτιλ κοπριτ καθαρμα# σιχαμα#
   γιφτ παλιοαλβαν αραπι# αραπαδεσ# μπασταρδ λοξα# loser stupid idiot retard`,
);
// Harmless words that look the same once the accents are gone: soft (μαλακός), wedding (γάμος), archdeacon.
const HARMLESS =
  /(?<!\p{L})(?:μαλακ(?:ά|ές|ή|ής|ό|ός|ού|ών|οί|ούς|ότ[εη]ρ\p{L}*|ότητ\p{L}*|ώ[νς]|ύν\p{L}*)|γάμ(?:ος|ου|ο|ε|οι)|γάμμα|αρχιδιάκ\p{L}*|αρχιδούκ\p{L}*)(?!\p{L})/giu;

const DISTRESS =
  /θελω να πεθανω|να αυτοκτονησω|θα αυτοκτονησω|να σκοτωθω|να κοψω τισ φλεβεσ|δε[ν]? θελω να ζω|δε[ν]? αξιζει να ζω|thelo na pethano|8elo na pe8ano|na aftoktoniso|na autoktonhsw|kill myself/u;

const DIGITS: Record<string, string> = {
  ...{ μηδεν: '0', ενα: '1', δυο: '2', τρια: '3', τεσσερα: '4', πεντε: '5', εξι: '6', εφτα: '7' },
  ...{ επτα: '7', οχτω: '8', οκτω: '8', εννια: '9', εννεα: '9' },
};
const APPS =
  /(?<![\p{L}\d])(?:insta(?:gram)?|snap(?:chat)?|tik ?tok|discord|viber|whats ?app|telegram|messenger|facebook|ινστα(?:γκραμ)?|σναπ|τικ ?τοκ|ντισκορντ|βαιμπερ|φεισμπουκ|μεσεντζερ)(?![\p{L}])/u;
const SAFE_SITES = /(?:^|\.)(?:gov\.gr|edu\.gr|sch\.gr|wikipedia\.org|geogebra\.org|desmos\.com)$/;

function links(text: string) {
  const found = text.match(/(?:https?:\/\/|www\.)[^\s<>()]+/giu) ?? [];
  const bare = text.match(
    /(?<![\p{L}\d.@/])(?:[a-z\d-]+\.)+(?:com|net|org|gr|gg|me|io|app|tv)(?:\/\S*)?(?![\p{L}\d])/giu,
  );
  return [...found, ...(bare ?? [])].filter((l) => {
    const host = l
      .replace(/^https?:\/\//i, '')
      .split(/[/?#:]/)[0]
      .toLowerCase();
    return !SAFE_SITES.test(host);
  });
}

export function checkText(...texts: (string | null | undefined)[]): TextVerdict {
  const raw = texts
    .filter(Boolean)
    .join('\n')
    .normalize('NFKC') // full-width and styled letters
    .replace(/\p{Cf}/gu, ''); // zero-width characters
  const reasons = new Set<TextReason>();
  const text = plain(raw);
  // "μ α λ α κ α" -> "μαλακα": three or more single letters in a row are one word
  const joined = plain(raw.replace(HARMLESS, ' ')).replace(
    /(?<!\p{L})\p{L}(?:[ .,\-_]+\p{L}(?!\p{L})){2,}/gu,
    (m) => m.replace(/[ .,\-_]/g, ''),
  );
  if (INSULT.test(joined)) reasons.add('insult');
  if (RUDE.test(joined)) reasons.add('rude');
  if (DISTRESS.test(text)) reasons.add('distress');

  const numbers = text.replace(/\p{L}+/gu, (w) => DIGITS[w] ?? w);
  if (/(?<!\d)(?:(?:\+|00) ?30[ .\-]*)?6[ .\-/]*9(?:[ .\-/()]*\d){8}(?!\d)/.test(numbers))
    reasons.add('phone');
  else if (
    /(?<!\d)(?:\+|00) ?30[ .\-]*2(?:[ .\-/()]*\d){9}(?!\d)|(?:τηλ|κινητο|σταθερο|til|thl|kinito)\S* .{0,20}?2(?:[ .\-/()]*\d){9}(?!\d)/u.test(
      numbers,
    )
  )
    reasons.add('phone');
  if (
    /[\w.+-]+\s*(?:@|\(at\)|\[at\]|παπακι)\s*[\w-]+\s*(?:\.|\(dot\)|τελεια)\s*[a-z]{2,}/u.test(text)
  )
    reasons.add('email');
  else if (/(?<![\p{L}\d])@[a-z_][\w.]{2,}/u.test(text) || APPS.test(text)) reasons.add('handle');
  if (!reasons.has('email') && links(raw).length) reasons.add('link');

  const list = [...reasons];
  return {
    verdict: list.some((r) => BLOCKS.includes(r)) ? 'block' : list.length ? 'hold' : 'ok',
    reasons: list,
  };
}
