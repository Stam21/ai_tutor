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
