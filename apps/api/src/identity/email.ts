export type SendEmail = (to: string, subject: string, text: string) => Promise<void>;

// shortcut: prints emails to the console; wire Amazon SES (Sprint 1 infra) before real users sign up.
export const consoleEmail: SendEmail = async (to, subject, text) => {
  if (process.env.NODE_ENV === 'production') throw new Error('No email provider configured');
  console.log(`[email] to=${to} | ${subject}\n${text}`);
};
