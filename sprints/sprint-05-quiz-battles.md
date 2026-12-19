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
