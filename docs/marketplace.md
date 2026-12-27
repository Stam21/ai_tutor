# Marketplace: how it works, and what to do before opening it

The teacher marketplace (`apps/api/src/marketplace`) is off in production until `MARKETPLACE=on`. While it is off its API answers 404, no page links to it, and exercises that teachers wrote are in no list.

## Before turning it on

1. **Ask an accountant to confirm the tax model.** The code follows the assumption in `sprints/sprint-08-marketplace.md`: the platform is the seller towards the buyer (EU Reg. 282/2011, Art. 9a), takes the whole price, and passes the teacher's part on. If the accountant says otherwise, `buy()` in `sales.ts` changes.
2. **Receipts.** The app does not talk to myDATA. Every sale is listed at `/cms/agora` until an administrator types in the number (ΜΑΡΚ) of the document issued elsewhere. Choose a provider before there are more sales than someone can enter by hand.
3. **Ask a lawyer** about public-school teachers (applications say who they are, and an administrator decides), the terms for sellers, and the refund rule below.
4. **Stripe Connect.** Turn on Connect (Express accounts) in the Stripe account. The keys are the same as for subscriptions. The webhook also needs these events: `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
5. **Have reviewers.** Every exercise and every product waits for a member of staff. Give an administrator the role with `update identity."user" set role = 'admin' where email = '...'`.
6. Set `MARKETPLACE_FEE_PERCENT` (default 25).

## Rules in the code

- **Teachers:** adults only. An administrator approves each application. The legal name, tax number and qualifications cannot change after approval. Only administrators see the tax number.
- **Exercises:** an approved teacher uses the same editor as staff, for their own exercises only, and can never publish. Staff do.
- **Products:** a pack (at least 5 exercises) or a roadmap (at least 2 weeks), from 2 to 200 €. A product may hold the teacher's own exercises and the platform's, never another teacher's. Changes to a product on sale wait for approval; until then the approved copy is sold. An approved change can never take an exercise away from someone who bought it.
- **Access:** `mayOpenSold` in `access.ts` is the one place that decides. Open are the samples (the first exercises of a pack, the first week of a roadmap), what the student bought, and the teacher's own. Bought exercises have no daily limit and stay open when the product or the whole marketplace stops.
- **Minors:** under 18 a linked parent pays. The student can send a request, which reaches the parent by email and at `/agora/mou`.
- **Refunds:** the buyer can take the money back within 14 days while no paid exercise of the teacher has been tried. An administrator can always refund. During a bank dispute the exercises are closed.
- **Money:** `ledger` holds three lines per sale and per refund that add up to zero. Its key makes a second credit impossible, also when Stripe sends the same payment under another event.
- **Reviews:** one per buyer, without a name. Phone numbers, emails and insults are refused, doubtful text and reported reviews wait for staff.
- **Numbers for teachers:** sales and earnings, never who bought. How students do on an exercise shows from 10 students up.
- **Account deletion:** sales stay for the tax books without the person. A teacher with sales leaves the legal name and tax number behind (tax law), everything else goes.

## Known limits

- **Pictures** in paid exercises have addresses that cannot be guessed, but they do not expire: someone who bought an exercise could share the address of a picture. Signed addresses need a private storage bucket.
- No PDF files, no bundles, no discount codes, no partial refunds.
- The shop filters in memory, which is fine for a few hundred products.
- Tested with a stand-in for Stripe only, never with a real Stripe account.
