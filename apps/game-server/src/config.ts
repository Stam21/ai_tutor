const secret = process.env.GAME_SERVER_SECRET;
if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32))
  throw new Error('GAME_SERVER_SECRET (32+ characters) is required in production');

export const config = {
  apiUrl: process.env.API_URL || 'http://localhost:4000',
  secret: secret || 'dev-game-server-secret-not-for-production', // same default as apps/api
};

/** Milliseconds. Tests and the load test shorten them. */
export const timing = {
  start: 3000, // «ετοιμάσου» before the first question
  round: 20_000,
  grace: 500, // an answer sent in the last moment may still be on its way
  reveal: 5000, // time to read the right answer
  joinWait: 10_000, // a matched player who never connects
  friendWait: 10 * 60_000,
  reconnect: 15_000,
  queueTick: 1000,
  botAfter: 20_000,
};
export const QUESTIONS = 7;
