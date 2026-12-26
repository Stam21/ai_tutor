# Sprint 5 — 1v1 Quiz Battles (Μονομαχίες)

**Goal:** Two students play a real-time quiz duel on a subject or chapter they choose, either matched by skill or by challenging a friend.

## Objectives

1. **Game server** (`apps/game-server`, Colyseus)
   - `BattleRoom`: authoritative state (questions, timer, scores). Clients only send answers.
   - Auth: short-lived JWT issued by the API and verified on room join.
   - Horizontal scaling: Colyseus presence and driver on Redis `state`. Each game-server process must be reachable at its own address (Colyseus `publicAddress`), because a player has to reach the process that holds their room. Plan this in infra: a public address per game node, or managed Colyseus Cloud.
   - Reconnection window (e.g. 15 s), so a brief network drop does not forfeit the match.
2. **Question supply**
   - Only fast-answer types are used: `mcq`, `true_false`, `numeric`, short `fill_blank`. They come from the same exercise bank, tagged `battle_eligible`.
   - Questions are picked from the chosen subject/chapter, at a difficulty near both players' average, without repeats from either player's recent battles.
   - Correct answers stay on the server only. Grading happens server-side.
3. **Format**
   - 7 questions, 20 s each, with points for speed. Both players see the same question at the same time.
   - After the match: question-by-question review with solutions (turns the game into learning). Missed questions are added to "Λάθη μου".
4. **Matchmaking**
   - Queue per (subject, school year) in Redis. Match by rating band, and widen the band over time.
   - Challenge a friend by link or code (friends system arrives in Sprint 7. Invite links work now).
   - Bot opponent after a 20 s wait, so there is always a game (uses real recorded answer timings). The bot is clearly labelled as a bot, and bot games do not change the rating.
5. **Rating & leaderboards**
   - Glicko-2 / Elo per subject. Season leaderboards (monthly) per subject and school year (Redis sorted sets, archived to Postgres).
   - Results written to `games.match` and `games.match_answer`, with events to ClickHouse (battle answers also feed mastery).
6. **Anti-cheat basics**
   - Server-side timing. Flag impossible response times and pairs of accounts that farm wins against each other.
   - A student could look a question up in the Λυσάρι during a battle. Battle questions therefore come from a separate pool that the Λυσάρι does not show (the questions appear in the post-match review).

## Deliverables
- Playable battles on web/PWA, with matchmaking, friend challenge, bots, ratings and leaderboard.

## Acceptance criteria
- 1,000 concurrent rooms on a single game-server node with p95 message latency under 100 ms (load test with a k6/Colyseus loadtest tool).
- Killing a game-server process mid-match does not corrupt ratings: the match is voided and players are notified.
- The answer key is not visible in client network traffic before the timer ends.

## Risks
- Low liquidity early (no opponent online). Bots and friend links mitigate this.

## Design decisions

- **Matchmaking queue:** one Colyseus `queue` room per (subject, school year). With `REDIS_URL` set, Colyseus keeps the room list in Redis, so every process sends players to the same queue. No separate Redis queue.
- **Database access:** the game server has none. It gets questions from, and reports results to, `/api/internal/games/*`, protected by a shared secret (`GAME_SERVER_SECRET`, which also signs the players' tokens).
- **Rating:** Elo per subject. Glicko-2 only pays off with many games per player and period.
- **Leaderboards:** Postgres queries, like the weekly XP leaderboard. One row per player, subject and month, so past seasons stay archived as they are.
- **Answer key:** sent after the round closes, which is when the 20 s are up or both players have locked an answer.
- **Interrupted matches:** each game-server process sends a heartbeat. The API voids the active matches of a process that has been silent for 15 s. Ratings change only in the transaction that stores a finished match.
- **Suspicious matches:** a flagged match is stored but does not change ratings.

## Task Tracker

### S05-T01 — Battle question pool

- Owner: backend
- Status: TODO
- Depends on: none
- Description: Questions tagged `battle_eligible` form a pool that the Λυσάρι does not show. The CMS rejects unsuitable ones. A picker chooses the questions of a match.
- Acceptance Criteria:
  - [ ] A `battle_eligible` exercise is missing from `/api/exercises`, `/api/search`, `/api/exercises/:id`, `/api/practice/check` and the adaptive picker, until the student has met it in a battle (then only the by-id endpoints serve it).
  - [ ] Publishing or tagging one fails with 400 unless it has exactly one sub-question of type `mcq`, `true_false`, `numeric` or `fill_blank` (at most 2 blanks).
  - [ ] The picker returns questions of the subject (and chapter), nearest difficulty first, and leaves out recently seen ones while enough others exist.
  - [ ] The dev seed has at least 14 battle questions.

### S05-T02 — Games module: matches, ratings, seasons

- Owner: backend
- Status: TODO
- Depends on: S05-T01
- Description: `games` schema and API: battle token, internal endpoints for the game server, Elo, monthly leaderboards, match review, anti-cheat flags, events, erasure.
- Acceptance Criteria:
  - [ ] `POST /api/games/token` returns a token that expires within 60 s. Parents and signed-out users are refused.
  - [ ] Internal endpoints answer 401 without the shared secret.
  - [ ] A result is stored once: a repeated or late result changes nothing. Bot, flagged and void matches do not change ratings.
  - [ ] Active matches of a silent game server become `void`.
  - [ ] Each answer emits `battle_answered`, which updates mastery. Missed questions appear in "Λάθη μου".
  - [ ] The review and leaderboard contain no real names or user ids.
  - [ ] Account erasure removes the user from every `games` table.

### S05-T03 — Game server

- Owner: backend
- Status: TODO
- Depends on: S05-T02
- Description: `apps/game-server` (Colyseus): `queue`, `battle` and `friend` rooms, bot opponent, reconnection, Redis scaling.
- Acceptance Criteria:
  - [ ] Two players get the same 7 questions at the same time. The server measures the answer time.
  - [ ] No message before the end of a round contains the answer key or whether an answer was right.
  - [ ] A dropped player can return within 15 s and gets the current question.
  - [ ] The rating band widens over time. After 20 s the player gets a bot, labelled as such.
  - [ ] Clients cannot create or join a `battle` room directly, nor join with an expired or forged token.
  - [ ] A graceful shutdown voids running matches and tells the players.

### S05-T04 — Game server: load test and deployment

- Owner: backend
- Status: TODO
- Depends on: S05-T03
- Description: Load test, Dockerfile, Render service, docs, CI.
- Acceptance Criteria:
  - [ ] 1,000 concurrent rooms on one process with p95 message latency under 100 ms, in GitHub Actions.
  - [ ] The image starts in production mode in CI.
  - [ ] `docs/deploy.md` covers the service, its variables and running several processes.

### S05-T05 — Μονομαχίες: battle UI

- Owner: frontend
- Status: TODO
- Depends on: S05-T03
- Description: `/monomaxies`: choose subject and chapter, find an opponent, challenge a friend by link or code, play, see the result.
- Acceptance Criteria:
  - [ ] Playwright: two browsers play a full match through a friend link, and one player gets a bot match.
  - [ ] Playwright: a match interrupted by a game-server kill shows the "δεν μετράει" message.
  - [ ] Usable by keyboard, axe clean, no horizontal scroll at 360 px, light and dark.

### S05-T06 — Μονομαχίες: review, ratings, leaderboard

- Owner: frontend
- Status: TODO
- Depends on: S05-T05
- Description: Question-by-question review with solutions, own rating and recent matches, monthly leaderboard. Everything also works in the mock-data preview.
- Acceptance Criteria:
  - [ ] The review shows both answers, the right answer and the solution.
  - [ ] Leaderboard per subject for the player's school year, with the current and previous months.
  - [ ] The GitHub Pages preview plays a full battle against a bot.

### S05-T07 — Τράπεζα ερωτήσεων μονομαχίας (teacher)

- Owner: human
- Status: BLOCKED
- Depends on: S05-T01
- Description: A teacher writes and approves the real battle questions in the CMS, with the tag `battle_eligible`. Suggested start: 40 per subject. They must not be committed to the repository while it is public, because the answers would be readable by anyone.
- Acceptance Criteria:
  - [ ] At least 40 published battle questions in one subject.
