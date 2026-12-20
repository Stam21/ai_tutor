const KEY = 'returnTo';

// The emailed parent-link token stays in sessionStorage (never in another URL) while the parent signs in or up.
export const setReturn = (path: string) => sessionStorage.setItem(KEY, path);
export const takeReturn = () => {
  const v = sessionStorage.getItem(KEY);
  return v?.startsWith('/goneis/syndesi?') ? v : null;
};
export const clearReturn = () => sessionStorage.removeItem(KEY);
