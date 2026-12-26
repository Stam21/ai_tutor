const KEY = 'returnTo';

// The emailed parent-link token stays in sessionStorage (never in another URL) while the parent signs in or up.
export const setReturn = (path: string) => sessionStorage.setItem(KEY, path);
type Target = '/goneis/syndesi?' | '/monomaxies?' | '/apodrasi?';
/** The remembered path, if it is one of these pages (never an arbitrary address). */
export const takeReturn = (...to: Target[]) => {
  const v = sessionStorage.getItem(KEY);
  return to.some((t) => v?.startsWith(t)) ? v : null;
};
export const clearReturn = () => sessionStorage.removeItem(KEY);
