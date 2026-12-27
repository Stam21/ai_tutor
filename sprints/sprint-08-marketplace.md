# Sprint 8 — Teacher Marketplace (Αγορά)

**Goal:** Verified teachers publish and sell exercise packs and study roadmaps. Students (or their parents) buy them, and teachers get paid.

## Objectives

1. **Teacher onboarding**
   - Teacher application: identity, qualifications (degree / φροντιστήριο), ΑΦΜ. Admin approval.
   - **Stripe Connect Express** onboarding for payouts (handles KYC).
   - Teacher storefront page (SEO-indexed, SSR): bio, subjects, ratings, products.
2. **Products**
   - **Exercise pack**: a set of exercises authored in the same CMS with the same schema (Sprint 2), so they work in the Λυσάρι player with interactivity and step solutions.
   - **Roadmap (πλάνο μελέτης)**: an ordered plan of weeks → objectives → exercises (own and platform ones) → milestones. Shown as a progress track to the buyer.
   - Optional PDF attachments (watermarked per buyer).
   - Free preview: the first N exercises or the first roadmap week.
   - Content goes through a review queue before it goes live (quality, copyright, no copied textbook or exam-prep-book content).
3. **Purchasing**
   - Checkout with Stripe (cards, Apple Pay, Google Pay). Stripe does not list IRIS among its payment methods (check again before launch); add a Greek provider such as Viva.com only if buyers ask for it. One-off purchase or bundled in a subscription later.
   - Buyers under 18 need parent approval, the same rule as subscriptions (Sprint 4). A request is sent to the parent account, and the parent pays.
   - **Entitlements table** (`marketplace.entitlement`): access checks in the content API filter teacher exercises by entitlement.
   - Refund window and dispute handling.
4. **Money flows**
   - Platform commission (e.g. 20–30%) via Stripe Connect application fees. Teachers' payouts run on a schedule.
   - **Greek tax compliance**:
     - Under EU VAT rules, a platform that charges the buyer and sets the terms for digital content is treated as the seller ("deemed supplier", Implementing Reg. 282/2011 Art. 9a). So the platform likely charges VAT (24% in Greece) on the full price and issues the buyer's receipt through the myDATA integration from Sprint 4. Each teacher invoices the platform for their share.
     - DAC7: report each seller's income to ΑΑΔΕ every year (EU platform rule).
     - Confirm this model with a Greek accountant before building it.
   - Double-entry style ledger table for every money movement (reconciliation with Stripe via webhooks, idempotent handlers).
5. **Reviews & discovery**
   - Verified-buyer ratings and reviews (moderated). Marketplace search and filters by subject, chapter, price and rating.
6. **Teacher analytics**
   - Sales, refunds and earnings, plus **how buyers perform on their exercises** (from ClickHouse: solve rates, where students get stuck). Shown only once at least 10 buyers have attempted an item, so no single student can be identified.

## Deliverables
- End-to-end: teacher onboards → publishes pack → student buys → solves it in the Λυσάρι → teacher sees the sale and analytics → payout.

## Acceptance criteria
- Purchased teacher content is unreachable by non-buyers (API and media URLs are signed and expire).
- Replayed or duplicate Stripe webhooks never double-credit (idempotency keys).
- Every sale produces a myDATA-registered document.

## Risks
- Tax and legal: get a Greek accountant/lawyer to sign off on the invoicing and DAC7 flow before launch.
- Low-quality content harms the brand. Keep the review gate and use ratings.
- Public-school teachers are restricted by law from paid private tutoring. Get legal advice on whether selling content counts as tutoring or as authorship income (πνευματικά δικαιώματα), and have teachers declare their status at onboarding.

## Design decisions

- Everything is built behind `MARKETPLACE` (off in production) with the tax model above as an assumption. What people have to do before opening is in `docs/marketplace.md`.
- A teacher's exercise is a normal exercise with an owner. Lists, search, the adaptive picker and battles leave it out; one function decides who may open it.
- No teacher role: approval is a row in `marketplace.teacher`, so a parent who sells keeps the pages about their children.
- Left out until someone asks: PDF attachments, bundles in the subscription, signed picture addresses, a myDATA connection (the number is typed in).

## Task Tracker

### S08-T01 Marketplace, switched off
- Status: done
- Owner: backend, frontend
- Depends on: -
- Acceptance criteria:
  - An adult applies, an administrator approves, and the teacher writes exercises, packs and roadmaps that staff review before sale.
  - Someone who has not bought a product opens only its samples, on the pages and through the API.
  - An adult or a linked parent pays once. Repeated webhooks credit nobody twice, and refunds and disputes close the exercises.
  - Buyers rate, teachers see sales and results from 10 students up, administrators see sales, missing receipts and yearly income.

### S08-T02 Open it
- Status: blocked (accountant, lawyer, Stripe Connect account, reviewers)
- Owner: product
- Depends on: S08-T01
- Acceptance criteria:
  - The steps in `docs/marketplace.md` are done, and a test purchase with real Stripe test keys passes.
