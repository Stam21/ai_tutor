/** Whole milliseconds from page open to submit; never negative, capped at the API's 1e9 limit. */
export const timeSpentMs = (openedAt: number, submittedAt: number) =>
  Math.min(Math.max(0, Math.floor(submittedAt - openedAt)), 1e9);
