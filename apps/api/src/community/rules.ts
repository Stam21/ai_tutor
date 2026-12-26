/** Numbers of the community rules in one place; the rules page (el.community.rules) must say the same. */
export const RULES = {
  minAge: 15,
  freshDays: 3, // a new member's first days: no pictures, no first messages, lower limits
  groupSize: 30,
  groupsPerMember: 20,
  reportsToHide: 3, // this many members hide a post until a moderator looks
  strikeDays: 180, // a strike counts for this long
  muteDays: 7, // second strike; the third one is a ban
  // per member: [how many, in how many minutes, how many while fresh]
  posts: [15, 60, 5],
  messages: [60, 10, 20],
  requests: [30, 24 * 60, 10],
  reports: [30, 24 * 60, 10],
  invites: [30, 60, 10],
} as const;
export type Limited = 'posts' | 'messages' | 'requests' | 'reports' | 'invites';

export type CommunityMode = 'off' | 'beta' | 'on';
/** Off in production until someone turns it on: moderators and legal advice come first (docs/community.md). */
export function communityMode(env = process.env): CommunityMode {
  const m = env.COMMUNITY;
  if (m === 'on' || m === 'off') return m;
  if (m === 'beta') return env.COMMUNITY_BETA_CODE ? 'beta' : 'off';
  return env.NODE_ENV === 'production' ? 'off' : 'on';
}
