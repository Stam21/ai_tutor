import { el } from '@ai-tutor/i18n';

/** Greek text for a sign-in or sign-up error. Better Auth's own messages are English, ours are already Greek. */
export function authError(e: { status?: number; code?: string; message?: string }) {
  if (e.status === 429) return el.form.tooMany;
  if (e.code === 'INVALID_EMAIL_OR_PASSWORD') return el.form.wrongLogin;
  if (e.code?.startsWith('USER_ALREADY_EXISTS')) return el.form.emailTaken;
  return /[α-ω]/i.test(e.message ?? '') ? e.message! : el.form.genericError;
}
