# Sprint 7 — Community (Κοινότητα)

**Goal:** Students connect, ask questions and share ideas in a space that is **safe for minors**.

## Objectives

1. **Profiles & friends**
   - Public profile: nickname (not real name by default), avatar, school year, subjects, badges, battle rating. Students choose what is visible.
   - Friend requests, friend list, "challenge to battle" and "invite to escape room" from a friend's profile.
2. **Q&A / discussion threads**
   - Forum per subject → chapter (mirrors the curriculum tree). Each thread can link to a specific exercise ("Δεν καταλαβαίνω το βήμα 3 εδώ").
   - Markdown + LaTeX + image posts, upvotes, "accepted answer", tags.
   - Every exercise page shows its own discussion thread.
   - Searchable through Meilisearch.
3. **Study groups (Ομάδες μελέτης)**
   - Small groups (up to 30) with a feed, shared exercise lists and group escape-room sessions. Teachers can create groups for their students.
4. **Messaging**
   - Direct messages **only between mutual friends who both have student accounts**. The rule goes by account role, not age, so an 18-year-old in Γ' can still message a 17-year-old classmate. Teacher and other non-student accounts never DM students. They reach students only inside teacher-created groups.
   - Real-time delivery through a NestJS WebSocket gateway (Socket.IO with the Redis adapter on Redis `state`). Colyseus stays for game rooms only.
5. **Moderation & safety** (non-negotiable)
   - Automated text filter: Greek profanity list, Greeklish handling, phone, email and social-handle detection, plus an ML moderation API.
   - Image moderation on upload.
   - Report button everywhere. Moderator queue in admin. Strikes, mutes and bans. Audit log.
   - Rate limits on posts and messages. New accounts are restricted for the first days.
   - Once the filter is live, switch on free-text chat in escape rooms (Sprint 6) behind the same filter.
   - Clear community rules page (Κανόνες Κοινότητας). DSA-compliant notice and action (EU Digital Services Act).
6. **Notifications**
   - In-app + push (web push now, native with the apps in summer 2027) + email, with per-type user preferences and quiet hours.

## Deliverables
- Profiles, friends, forums, groups, DMs, moderation tooling.

## Acceptance criteria
- A post with a phone number or an insult in Greek or Greeklish is blocked or held for review.
- A non-friend, or any teacher account, cannot DM a student.
- Moderators can act on a report within the admin UI in under 3 clicks.

## Risks
- Community is the highest-risk feature legally and reputationally. Launch it gradually (beta groups first) and staff moderation before opening it up.

## Design decisions

- **Closed by default.** `COMMUNITY` is `off` in production, then `beta` with a code, then `on`. See `docs/community.md`.
- **Age 15 or older.** Greece bans social media for under-15s from 1 January 2027. Whether this community falls under the law needs a lawyer.
- **Members only.** Nothing in the community is visible without signing in, so it is not in search engines.
- **One queue.** Member reports, text held by the filter, pictures and objections are rows of the same table.
- **No ML moderation service yet.** It needs a provider contract. All pictures wait for a person instead.
- **Messages arrive by asking the server every few seconds**, not through Socket.IO and Redis. The rules are the same, and there is nothing more to run. Change it when members notice the delay or the requests cost too much.
- **Search in Postgres**, like the Λυσάρι. No Meilisearch.
- **Teacher accounts come in Sprint 8.** Until then authors and moderators count as staff and follow the same limits.
- **Escape-room chat only in teams made with a code.** Teams of strangers keep the preset phrases, for the same reason that private messages need a friendship.

## Task Tracker

### S07-T01 — Safety rules and community API
Owner: backend. Depends on: S06-T02.
Status: IN REVIEW
Acceptance criteria:
- A post with a mobile number or an insult in Greek or Greeklish is refused; doubtful text is held.
- Only two student friends can write to each other. No staff account can message a student.
- One moderator decision closes a case, informs both sides and is logged; strikes grow into a mute and a ban; objections work.
- Under-15s, parents and accounts without settled consent cannot enter. Off in production by default.
- Account erasure leaves nothing of the member behind.

### S07-T02 — Community pages
Owner: frontend. Depends on: S07-T01.
Status: IN REVIEW
Acceptance criteria:
- Join, profile, friends, questions, exercise discussion, groups, messages, notifications, rules and objections work at 360 px, light and dark, with no serious axe finding.
- A moderator acts on a report in fewer than 3 clicks (Playwright).
- A game code can be sent to a friend or a group.

### S07-T03 — Escape-room chat behind the filter
Owner: backend and frontend. Depends on: S07-T02.
Status: IN REVIEW
Acceptance criteria:
- Free text passes the same filter. Only community members can send or see it.
- A reported line reaches the moderators as the game server saw it.

### S07-T04 — Notifications outside the app
Owner: backend and frontend. Depends on: S07-T02.
Status: IN REVIEW
Acceptance criteria:
- Web push and email per type, off until the member turns them on, silent during quiet hours.
