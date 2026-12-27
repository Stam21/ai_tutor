import { expect, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

export const as = async (page: Page, persona: string, path = '') => {
  await page.goto('./');
  if (persona !== 'guest') {
    await page.getByTestId('persona').selectOption(persona);
    await expect(page.getByRole('link', { name: el.nav.signIn })).toHaveCount(0);
  }
  if (path) await page.goto(`./${path}`);
};

export const PAGES: [persona: string, path: string, text: string][] = [
  ['guest', '', ''],
  ['guest', 'syndesi', el.nav.signIn],
  ['guest', 'eggrafi', el.nav.signUp],
  ['guest', 'oroi', el.legal.terms],
  ['guest', 'aporrito', el.legal.privacy],
  ['guest', 'goneis/epivevaiosi?token=abc', ''],
  ['guest', 'goneis/syndesi?token=abc', ''],
  ['guest', 'lysari', el.lysari.title],
  ['guest', 'lysari/math', 'Μαθηματικά'],
  ['guest', 'lysari/math/tree', 'Μαθηματικά'],
  ['student', '', 'Μαρία'],
  ['student', 'lysari', el.lysari.title],
  ['student', 'lysari/physics', 'Φυσική'],
  ['student', 'lysari/ancient-greek', 'Αρχαία Ελληνικά'],
  ['student', 'lysari/askisi/1', 'Από τη σύνθεση στον τύπο'],
  ['student', 'lysari/askisi/38', ''], // ngl: a text with verses
  ['student', 'lysari/askisi/112', ''], // informatics: code
  ['student', 'lysari/anazitisi?q=παραγωγος', el.search.title],
  ['student', 'lysari/gia-mena?subject=math', el.adaptive.title],
  ['student', 'lysari/apothikevmena', el.library.bookmarksTitle],
  ['student', 'lysari/lathi', el.library.mistakesTitle],
  ['student', 'pinakas?subject=math', 'Μαρία'],
  ['student', 'pinakas/plano?subject=math', el.plan.title],
  ['guest', 'monomaxies?kodikos=ABC234', el.battle.invitedTitle],
  ['student', 'monomaxies', el.battle.title],
  ['student', 'monomaxies/katataxi', el.battle.leaderboard],
  ['parent', 'monomaxies', el.battle.title],
  ['guest', 'apodrasi?kodikos=ABC234', el.escape.invitedTitle],
  ['student', 'apodrasi', el.escape.title],
  ['guest', 'koinotita', el.community.title],
  ['guest', 'koinotita/kanones', el.community.rules.title],
  ['minor', 'koinotita', el.community.title],
  ['premium', 'koinotita', el.community.profile.joinTitle],
  ['student', 'koinotita', el.community.title],
  ['student', 'koinotita/erotisi/1', 'Rolle'],
  ['student', 'koinotita/erotisi/neo?askisi=1', el.community.question.askTitle],
  ['student', 'koinotita/omades', el.community.group.title],
  ['student', 'koinotita/omades/thetikes', 'Θετικές'],
  ['student', 'koinotita/filoi', el.community.friends.title],
  ['student', 'koinotita/minimata/nikos.k', 'nikos.k'],
  ['student', 'koinotita/melos/nikos.k', 'nikos.k'],
  ['student', 'koinotita/profil', el.community.profile.editTitle],
  ['student', 'koinotita/eidopoiiseis', el.community.notices.title],
  ['student', 'koinotita/apofaseis', el.community.decisions.title],
  ['moderator', 'koinotita/elegxos', el.community.moderation.title],
  ['guest', 'agora', el.market.title],
  ['student', 'agora/1', 'Παράγωγοι και ολοκληρώματα σε βάθος'],
  ['premium', 'agora/2', 'Ανάλυση σε τρεις εβδομάδες'],
  ['parent', 'agora/2', 'Ανάλυση σε τρεις εβδομάδες'],
  ['guest', 'agora/kathigitis/2', 'Πέτρος'],
  ['parent', 'agora/mou', el.market.mine.title],
  ['student', 'didasko', el.market.teach.title],
  ['teacher', 'didasko', el.market.teach.title],
  ['teacher', 'didasko/proion/2', 'Ανάλυση σε τρεις εβδομάδες'],
  ['teacher', 'cms', el.cms.title],
  ['admin', 'cms/agora', el.market.desk.title],
  ['student', 'katataxi', el.gamification.title],
  ['student', 'logariasmos', el.account.title],
  ['student', 'syndromi', el.billing.title],
  ['student', 'syndesi-gonea', el.parent.requestTitle],
  ['profile', 'sinexeia-profilou', ''],
  ['parent', 'goneis/paidia', el.parent.homeTitle],
  ['parent', 'goneis/paidia/child-anna', 'Άννα'],
  ['parent', 'syndromi', el.billing.title],
  ['author', 'cms', el.cms.title],
  ['author', 'cms/neo', el.cms.new],
  ['author', 'cms/1', el.cms.edit],
  ['author', 'cms/poiotita', el.cmsQuality.title],
  ['author', 'cms/apodraseis', el.cmsRooms.title],
  ['author', 'cms/apodraseis/analysi', el.cmsRooms.edit],
];
