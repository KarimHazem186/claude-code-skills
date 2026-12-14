# Manual QA checklist and bug reports

Read this when the user wants to test the app by hand before a release, wants a checklist for a tester or client, or reports a bug in their own words. Write the checklist in the user's language, in plain words; keep technical terms in English.

---

## 1. Release checklist (adapt to the app; 15–30 minutes)

Do it on **a real phone** and **a laptop**, in **every language the app has**. Tick each line; anything that fails becomes a bug report.

**Before you start**
- [ ] Use the test/staging site (with the payment provider's test mode and test cards). On production, only do the "After release" checks below; a real payment there is a real charge (refund it afterwards). Never test with real customers' data.
- [ ] Note the version/date being tested.

**Main flows**
- [ ] Sign up with a new email → confirmation → log in → log out → log in again
- [ ] Forgot password → email arrives → new password works
- [ ] The main action of the app (book, order, post, pay) from start to finish
- [ ] Checkout: total is right with and without a coupon, with 2 items and quantity changes; one order is created even if you press Pay twice
- [ ] The result shows in the user's list (my orders / my bookings) and in the admin panel

**Who can see what**
- [ ] Log in as user B, open a link to user A's order/page (copy it from A's account) → must be refused
- [ ] Logged out, open a private page → sent to login

**Wrong input**
- [ ] Empty form, spaces only, very long text, emoji
- [ ] Phone number typed with Arabic digits (٠١٠…) is accepted
- [ ] Wrong email format, past date, negative quantity → clear message, typed data not lost

**Phone and language**
- [ ] Every main page on the phone: nothing cut off, no sideways scrolling, buttons easy to tap
- [ ] Arabic: page reads right-to-left, numbers and prices look right, no English left untranslated
- [ ] Rotate the phone; zoom the text bigger

**Bad conditions**
- [ ] Slow network (Chrome DevTools → Network → Slow 4G): loading shows, no double orders
- [ ] Turn off the internet mid-action: a clear message, no lost work
- [ ] Refresh in the middle of checkout; press Back after paying

**After release**
- [ ] Open the live site, log in, do the main action once
- [ ] Check error tracking / logs for new errors in the first hour

---

## 2. Bug report template

```markdown
**Title:** Coupon SAVE10 (10 EGP off) takes less off than it should (Arabic, phone)

**Steps to reproduce**
1. Open https://staging.example.com/ar on an iPhone 13 (Safari)
2. Add "Blue mug" (100 EGP) to the cart
3. Enter coupon SAVE10 and press "تطبيق"

**Expected:** total 102.60 EGP (10 EGP off, then 14% VAT)
**Actual:** total 104.00 EGP

**How often:** every time (3/3)
**Device / browser / language:** iPhone 13, iOS 18, Safari, Arabic
**Account:** test user tester1@test.local (no passwords in the report)
**Evidence:** screenshot or short screen recording; time it happened (for the logs)
**Severity:** Critical — customers are overcharged
```

Severity in plain words:
- **Critical:** money is wrong, data is lost or leaked, nobody can log in or pay
- **High:** a main flow is broken for some users (a device, a language)
- **Medium:** a workaround exists
- **Low:** looks wrong but works

---

## 3. From a bug report to a regression test

1. Reproduce it yourself from the steps (or ask for the missing step: device, language, account type).
2. Find the smallest place it shows: a pure function (unit test), a route (integration test), or only in the browser (E2E).
3. Write the test with the exact input from the report; **run it and see it fail** on the current code.
4. Fix the code; see it pass; run the whole suite.
5. Name the test after the bug so it isn't deleted later (`coupon is applied before VAT — bug: SAVE10 raised total`).
6. Add the step to the manual checklist if the area has no E2E test.
