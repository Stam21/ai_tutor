# Sprint 6 — Co-op Escape Room

**Goal:** 2–4 students team up to escape a themed room by solving curriculum puzzles together under a time limit.

## Objectives

1. **Room content model** (`games.escape_room`, authored in the CMS)
   - A room is a **graph of puzzles**: each puzzle links to an exercise (or a group of them) plus a "lock" (code, ordering, combination). Solving one unlocks the next nodes.
   - Puzzles can be **split across players**: each player sees part of the data (for example, one has the graph and another has the equation), so they must communicate. This makes the game truly co-op.
   - The final code is derived from earlier answers (e.g. the digits of the computed limits).
   - Theme and story text, background art and items as media assets. Rooms are tagged by subject and chapters.
2. **Game server**
   - `EscapeRoom` Colyseus room: shared state (unlocked puzzles, inventory, timer, hints used), per-player private views.
   - Team chat with **preset quick messages only** ("Βρήκα κάτι!", "Χρειάζομαι βοήθεια εδώ"). Free-text chat is switched on in Sprint 7, once the moderation filter exists. No voice in v1.
   - Hint system: costs time or points and reuses the step solutions of the linked exercises.
3. **Lobby**
   - Create a private lobby and invite friends by code/link, or quick-match into public lobbies by subject and school year.
   - Supports late join and leave. The room scales difficulty to the team size.
4. **Client experience**
   - 2D room scene (HTML/CSS or PixiJS). Clickable objects open puzzles in the standard exercise player from Sprint 3.
   - End screen: time, hints used, team and per-player contribution, review of every exercise with solutions.
5. **Content**
   - Launch with **4 rooms** across the seed subjects, each taking about 20–30 min. Build a room template so content authors can create rooms without engineers.
6. **Data**
   - Puzzle solve events go to ClickHouse and count toward mastery (credit is weighted by who actually solved the puzzle).

## Deliverables
- 4 playable co-op rooms, lobby, invites, hints, results.

## Acceptance criteria
- A 3-player team can finish a room even if one player disconnects (their split puzzle data is passed to the remaining players).
- Authors can build a new room in the CMS without code changes.

## Risks
- Puzzle design is a game-design skill, not just exercise writing. Involve a designer and playtest with students.
