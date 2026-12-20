# Stored balances and signup offers: store credit, gift cards, points, referrals, first-order coupons

Read this when building or reviewing anything that gives a customer a balance to spend later (store credit, refunds as credit, gift cards, loyalty or reward points, cashback, prepaid credits) or a reward for being new (first-order discount, free trial, referral reward). Payments, real-money wallets and free trials of paid plans are `payments-engineer`'s; rate limiting mechanics are `security-engineer`'s; the terms page is `privacy-legal`'s.

AI's usual version is `user.points += 10` and `if (user.credit >= x) user.credit -= x; save()`. Two parallel checkouts both see the credit and both spend it, points stay after the order is refunded, and nobody can explain a balance. Signup offers fail differently: one person opens 50 accounts.

---

## 1. Every balance is a ledger plus one atomic spend

```sql
create table balance_entries (               -- append-only: no update/delete route
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers,
  wallet text not null check (wallet in ('credit', 'points')),   -- credit in piasters, points as whole points
  kind text not null check (kind in ('grant', 'earn', 'spend', 'expire', 'earn_reversal', 'spend_return', 'gift_redeem')),
  amount bigint not null,                    -- + adds, − removes
  order_id uuid references orders,
  return_id uuid references return_requests, -- set on spend_return / earn_reversal for a partial return
  reason text, actor_id uuid,                -- staff grants need a reason (audit via admin-dashboard)
  created_at timestamptz not null default now()
);
-- each order earns, spends and is cancelled at most once per wallet …
create unique index balance_once_per_order on balance_entries (order_id, wallet, kind)
  where order_id is not null and return_id is null;
-- … and each return reverses at most once, so two partial returns of one order both work
create unique index balance_once_per_return on balance_entries (return_id, wallet, kind)
  where return_id is not null;
create table customer_balances (             -- the fast number; always equals the sum of entries
  customer_id uuid not null references customers,
  wallet text not null,
  balance bigint not null default 0 check (balance >= 0),
  primary key (customer_id, wallet)
);
```

**Spend inside the order transaction**, the same way stock is decremented:

```sql
with u as (
  update customer_balances set balance = balance - $3
   where customer_id = $1 and wallet = $2 and balance >= $3
  returning customer_id, wallet
)
insert into balance_entries (customer_id, wallet, kind, amount, order_id)
select customer_id, wallet, 'spend', -$3, $4 from u;   -- 0 rows inserted → not enough: roll back the order
```

Prisma: `updateMany({ where: { customerId, wallet, balance: { gte: x } }, data: { balance: { decrement: x } } })` and check `count === 1`. Mongoose: `findOneAndUpdate({ customerId, wallet, balance: { $gte: x } }, { $inc: { balance: -x } }, { session })` and check it isn't null. Supabase: a Postgres function called with `rpc()` (like `place_order`), with no customer UPDATE policy on `customer_balances`. **Never trust a `useCredit` amount from the body beyond "use my credit": the server decides how much**, capped by the order total in `computeTotals`.

- **Credit used is a payment method, not a discount**: the order line prices and VAT stay the same; the amount due drops. (Ask the accountant if the shop is VAT-registered and sells gift cards, since tax on gift cards can differ from tax on goods.)
- A nightly check: `customer_balances.balance = sum(balance_entries.amount)` per customer and wallet; alert on any difference. The columns are `bigint`: node-pg returns them (and `sum()`) as strings, so convert with `BigInt(row.balance)` before adding in JS, never `a + b` on the raw values (Prisma returns `BigInt` already).

## 2. Undo exactly once

Inside the cancel / return / refund transition that already runs once (pricing-stock-orders.md §4):

- **Return what the order spent:** a `spend_return` entry and `balance + x` (with `return_id` for a partial return). The unique indexes stop the same cancel or return from running twice.
- **Take back what the order earned:** an `earn_reversal` entry. If the customer already spent those points, take back what's left and record the shortfall; the owner decides whether to deduct it from the money refund. Don't let the check constraint turn a refund into a 500.
- **Earn points only when the order is `delivered`** (better: after the return window), not when it's placed, so most cancels never need a reversal.
- Partial return: reverse the earned points and return the spent credit in proportion to the returned lines (same share math as the coupon share).

## 3. Gift cards and redeemable codes

- **Long, random codes**: 16+ characters from a no-confusion alphabet (no 0/O, 1/I), shown in groups (`95C7-BGZL-JAVW-XPXK`). Never sequential, never short.
- **Store only a hash of the code** (`sha256` of the normalized code) plus the last 4 characters for display, so a database leak doesn't hand out spendable codes.
- `gift_cards(id, code_hash unique, last4, currency, initial bigint, balance bigint check (balance >= 0), expires_at, status)`. Redeem or spend with the same atomic conditional update (`… where code_hash = $1 and status = 'active' and balance >= $2`).
- **Rate-limit the redeem/check endpoint** per IP and per account (e.g. 5 tries per minute, a lock after 20 failures in a day) and give the same answer for "wrong code" and "used code".
- Expiry and what happens to an unused balance are terms the owner sets; check them against consumer law with `privacy-legal` before printing them on the card.

```js
import { randomBytes, createHash } from 'node:crypto';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';        // 32 symbols: no modulo bias with bytes
export function newGiftCode() {
  let s = '';
  for (const b of randomBytes(16)) s += ALPHABET[b % ALPHABET.length];
  return s.match(/.{4}/g).join('-');
}
export const codeHash = (code) =>
  createHash('sha256').update(code.replace(/[^A-Z0-9]/gi, '').toUpperCase()).digest('hex');
```

## 4. Store credit is not cash

- **Store credit can't be withdrawn, transferred to another customer or turned into money.** A balance people top up, send to each other or cash out is e-money (regulated; in Egypt the Central Bank): that's `payments-engineer`'s boundary, push back on it.
- A refund paid as store credit instead of money: only when the customer chooses it (or the returns policy and the law allow it; `privacy-legal` checks the wording).
- Show the balance and its history to the customer (from the ledger), and to staff in the customer's timeline.

## 5. Signup offers: first order, free trial, referral

One person with Gmail dots (`a.hmed@`), `+tag` aliases (`ahmed+2@`), disposable emails or a new SIM can look like 50 new customers. So "new customer" is decided by **who the person is**, not by "a new account":

- **Claim keys:** the verified phone in E.164 (COD needs a phone anyway), the normalized email, and, when the payment provider returns one, the card fingerprint. Optionally the delivery address (normalized) for physical goods.
- **Record the claim in the order transaction** with a unique constraint, so two parallel "first orders" can't both win:

```sql
create table offer_claims (
  offer text not null,                       -- 'first_order', 'referral_reward', 'trial' (payments-engineer), …
  claim_key text not null,                   -- 'phone:+201001234567', 'email:ahmedali@gmail.com', 'card:<fingerprint>'
  order_id uuid references orders,
  created_at timestamptz default now(),
  primary key (offer, claim_key)
);
-- insert one row per key; any unique violation → not eligible (roll back, show the normal price)
-- cancelling the order deletes its claims, inside the cancel transition, so the customer can still use the offer
```

- **Normalize the email only for this key** (never change the address you send to):

```js
export function normalizeEmailKey(email) {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return null;
  let local = e.slice(0, at).split('+')[0];  // drop +tag (many providers support it)
  let domain = e.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replaceAll('.', '');       // Gmail ignores dots
    domain = 'gmail.com';
  }
  if (!local) return null;
  return `${local}@${domain}`;
}
// normalizeEmailKey(' Ahmed.Ali+promo@GMail.com ') → 'ahmedali@gmail.com'
```

- Block disposable email domains for offers using a maintained list (keep it updated), or simply require a verified phone for any signup reward.
- Free trials of a paid plan use the same claim keys (`payments-engineer` owns the trial itself).

### Referrals

- One reward per referred customer: unique `referred_customer_id` in `referrals`.
- **Pay the reward only after the referred customer's first order is delivered and past the return window**, as a `grant` entry in the ledger (never cash).
- **No self-referral:** no reward when the referred account shares the referrer's phone, normalized email, delivery address, card fingerprint or device id. Record the match and let the owner see it.
- Cap rewards per referrer per month, and show the owner a list of the top referrers to spot farms.
- The referred customer's welcome discount is a first-order offer (claim keys above), not a second free coupon per account.

## 6. Tests to hand to qa-engineer

- Two parallel checkouts each using the full credit of 100 EGP → one succeeds, one is refused; balance 0, never negative.
- Cancel an order that spent credit and earned points, twice in parallel → credit returned once, points reversed once.
- Return line 1 of an order on Monday and line 2 on Wednesday → both returns give back their share; repeating either one does nothing.
- `customer_balances` equals the sum of `balance_entries` after the tests.
- Gift card: 30 wrong codes from one IP → rate-limited; a used code and a wrong code get the same message.
- First-order offer with `ahmed.ali+1@gmail.com` after `ahmedali@gmail.com` already used it → refused; the same phone on a new account → refused; after the first order is cancelled → allowed again.
- Referral where the referred account has the referrer's phone → no reward; a legit referral → reward only after delivery + return window.
