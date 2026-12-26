# Community: how it is kept safe, and what to do before opening it

The community (`apps/api/src/community`) is off in production until `COMMUNITY` is set.

| `COMMUNITY`    | Meaning                                                          |
| -------------- | ---------------------------------------------------------------- |
| unset or `off` | Nobody gets in. The menu entry is hidden.                        |
| `beta`         | Joining needs `COMMUNITY_BETA_CODE`. Give it to one class first. |
| `on`           | Every student who may take part can join.                        |

## Before turning it on

1. **Ask a lawyer about the Greek law that bans social media for under-15s from 1 January 2027.** Find out whether this community counts as social media and which age check it needs. The app refuses accounts under 15, but it only knows the birth date the student typed at sign-up.
2. **Approve the rules page** (`/koinotita/kanones`) and the contact address on it. The text is a draft.
3. **Have moderators.** Someone has to look at the queue every day, and quickly when the badge says a member may be in danger. Give an account the role with `update identity."user" set role = 'moderator' where email = '...'`. The moderator then joins the community once with a nickname.
4. **Check the helpline numbers** shown to students (`el.community.help`).
5. **Optional: push notifications.** Run `npx web-push generate-vapid-keys` once and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` on the API. Without them only email is offered.
6. Open with `beta` and one class.

## Rules in the code

- **Who:** students aged 15 or older with settled parental consent, and staff. Parents are left out.
- **Names:** members see nicknames only. The surname of the account is refused as a nickname. No API answer contains another member's id, name or email.
- **Private messages:** only between two friends who both have student accounts. Staff can never send or receive one, and cannot enter a group that a student made.
- **Text filter** (`packages/content-schema/src/text-filter.ts`): phone numbers, emails and strong insults are refused, in Greek, Greeklish and simple disguises. Milder insults, social-media names, links and signs of distress wait for a moderator. In private messages everything doubtful is refused, except signs of distress: the message is delivered, the writer sees helplines, and a moderator sees it first.
- **Escape-room chat:** only in teams made with a code, never with strangers the game has matched, and only for students who are members, past their first days and not muted. The game server filters each line like a private message and keeps the last 50 until the game ends. A report carries the line as the server got it.
- **Pictures:** always wait for a moderator. The API removes the camera data (place, time, device) before it stores them.
- **New members:** for 3 days they have lower limits, no pictures and no first messages.
- **Reports:** three members' reports hide a post until a moderator decides.
- **Strikes:** first a warning, then a week without writing, then a ban. A strike counts for 180 days. The numbers are in `rules.ts`.
- **Objections:** the writer sees each decision and the text it is about, and can object once, also after a ban. A decision that is taken back lifts its strike, mute or ban.
- **Outside the app:** push and email per topic, all off until the member turns them on, silent from 22:00 to 8:00 unless changed, at most one email an hour. They never contain names or what someone wrote.
- **Log:** every decision is in `community.audit_log`.
- **Account deletion** removes all of a member's posts, messages, pictures and reports. Answers by others stay.

## Known limits

- A mute takes effect in the escape-room chat at the member's next game, not in the running one. Blocking someone does not hide their lines there.
- The word lists do not understand meaning. An ML moderation service would sit behind `checkText`; choosing one needs a contract and a data-processing agreement.
- The same moderator can decide an objection to their own decision. Use a second person when there is one.
- A banned person can come back with a new account.
- Pictures of posts that were removed stay in storage, for objections, until the account is deleted.
