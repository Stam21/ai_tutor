import type { Auth } from './auth';

export const TEST_EMAIL = 'test@example.com';

// Dev only (identity.module guards it): login "test" = test@example.com / "test". Bypasses sign-up so the
// 8-character rule stays for real users. Idempotent on the email.
export async function seedTestUser(auth: Auth) {
  const ctx = await auth.$context;
  if (await ctx.internalAdapter.findUserByEmail(TEST_EMAIL)) return;
  const u = await ctx.internalAdapter.createUser(
    {
      name: 'Test',
      email: TEST_EMAIL,
      emailVerified: true,
      birthDate: new Date('2008-01-01'),
      schoolType: 'GEL',
      schoolClass: 'A',
      consentStatus: 'not_required',
    } as never,
    undefined as never,
  ); // shortcut: casts depend on Better Auth internal createUser signature, revisit on upgrade
  await ctx.internalAdapter.linkAccount({
    userId: u.id,
    providerId: 'credential',
    accountId: u.id,
    password: await ctx.password.hash('test'),
  });
}
