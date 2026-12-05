# Admin statistics page — design

Date: 2026-12-05. Trello card: « Statistiques dans admin à configurer ».

## Decisions (Arnold, 2026-12-05)

A dedicated page `/admin/statistics` (the « Statistiques » menu link opens it), filterable by event, with:

1. **Per-event summary**: tickets sold online vs added by hand, revenue actually collected
   (Stripe amounts, after promo codes, taxes included), tickets left, per ticket type.
2. **Attendance**: tickets scanned at the door / tickets issued.
3. **Sales over time**: tickets and revenue per week.
4. **Promo codes**: uses, tickets, revenue and discount per code.
5. **Site visits**: page views and unique visitors per day and per page, counted in-house
   without cookies (no IP stored).

Also fixed: the dashboard only read the 100 most recent reservations (there are 259).

## Data

- Reservations: all of them (paged). `paymentIntent` starting with `pi_` = sold online; anything else
  (e.g. « Ajout manuel ») = added by hand, no money. `available === false` = scanned at the door.
- Stripe: succeeded PaymentIntents listed since the oldest reservation, matched by id. Amount = money
  collected (taxes included). If Stripe cannot be reached, revenue falls back to catalogue prices and
  the page says it is an estimate.
- Promo discount: new payments store `subtotalCents`, `discountCents`, `taxCents`, `province` in their
  metadata. For older payments the discount is estimated from the current promo code definition and
  shown as an estimate.
- Weeks start on Monday, Montréal time (`America/Toronto`).

## Visits (no cookies)

- `VisitTracker` (public layout only) sends `POST /api/visit {path}` with `sendBeacon` on each page
  change. Not sent when the browser asks not to be tracked (Do Not Track / Global Privacy Control).
- The route ignores bots, admin sessions and invalid paths, then:
  - increments the views of `(day, path)` in `site_page_views`;
  - computes `HMAC(secret, day | IP | user agent)` (IP never stored) and tries to create a mark with
    that id in `site_visitor_marks`; if it is new, increments `visitors` of the day in `site_visits_daily`
    (and `views` there on every hit);
  - deletes a few marks older than 2 days on each call, so marks live about 48 hours.
- Counters use read-then-write: a hit can be lost under heavy concurrency, acceptable for this site.
- Collections are created by `scripts/setup-stats-collections.mjs` (idempotent).
- Privacy policy (FR/EN) updated to describe this counting.

## Code

- `src/utils/statistics.ts`: pure computation, unit tested.
- `src/utils/visits.ts`: pure helpers (bot filter, path normalisation, day key, ids), unit tested.
- `src/app/actions/adminStatistics.ts`: loads data (admin only), Stripe, visits.
- `src/app/api/visit/route.ts`, `src/components/VisitTracker.tsx`.
- `src/app/admin/(protected)/statistics/page.tsx` + `src/components/admin/statistics/*`.
