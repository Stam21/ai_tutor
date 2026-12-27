import { z } from 'zod';

export class BillingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const stripeConfig = () => ({
  key: process.env.STRIPE_SECRET_KEY,
  secret: process.env.STRIPE_WEBHOOK_SECRET,
  price: process.env.STRIPE_PRICE_ID,
});

/** One Stripe call. With a form it is a POST; `once` makes a repeated call do nothing twice. */
export async function stripe<T>(
  path: string,
  shape: z.ZodType<T>,
  form?: Record<string, string>,
  { fetchFn = fetch, once }: { fetchFn?: typeof fetch; once?: string } = {},
): Promise<T> {
  const { key } = stripeConfig();
  if (!key) throw new BillingError(503, 'BILLING_NOT_CONFIGURED');
  const res = await fetchFn(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, ...(once ? { 'Idempotency-Key': once } : {}) },
    body: form && new URLSearchParams(form),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const out = shape.safeParse(await res?.json().catch(() => null));
  if (!res?.ok || !out.success) throw new BillingError(502, 'STRIPE_ERROR');
  return out.data;
}
