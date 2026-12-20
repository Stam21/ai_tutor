export type SendEmail = (to: string, subject: string, text: string) => Promise<void>;

export const consoleEmail: SendEmail = async (to, subject, text) => {
  if (process.env.NODE_ENV === 'production') throw new Error('No email provider configured');
  console.log(`[email] to=${to} | ${subject}\n${text}`);
};

// async, so any failure is a rejected Promise; logs the status only, never recipient or body.
export const resendEmail: SendEmail = async (to, subject, text) => {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(`[email] resend failed: HTTP ${res.status}`);
      throw new Error(`Email provider error ${res.status}`);
    }
  } catch (e) {
    if (!(e instanceof Error && e.message.startsWith('Email provider error')))
      console.error(`[email] resend failed: ${e instanceof Error ? e.name : 'unknown'}`);
    throw e;
  }
};

/** Boot check: production must not fall back to the throwing console sender. */
export function assertEmailConfig() {
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)
  )
    throw new Error('RESEND_API_KEY and EMAIL_FROM are required in production');
}

/** Resend when RESEND_API_KEY is set, else the console sender (which throws in production). */
export const defaultEmail: SendEmail = (to, subject, text) =>
  (process.env.RESEND_API_KEY ? resendEmail : consoleEmail)(to, subject, text);
