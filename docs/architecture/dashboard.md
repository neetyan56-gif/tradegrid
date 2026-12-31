# Dashboard

One request, GET `/overview`, answers the whole page from the business's own rows (`apps/api/src/overview.ts`). Nothing is stored or cached, and an empty business shows zeros.

| Figure | Definition |
|---|---|
| Revenue received | Payments received in the period, tax included |
| Invoiced | Invoices marked as sent and dated in the period, tax included. Drafts and cancelled ones do not count |
| Outstanding invoices | Sent or partly paid invoices, total minus payments. Not limited to the period |
| Overdue | The part of that whose due date has passed |
| Recorded expenses | Job costs dated in the period, also by category |
| Active jobs | Scheduled, in progress or on hold. New requests are counted on their own |
| Completed jobs | Marked completed in the period |
| Upcoming appointments | Scheduled jobs starting between now and the end of 7 days |
| New customer requests | Jobs with status New request |
| Available team members | Active members with no job in progress or booked today |

- Days begin and end at midnight in the business's time zone, also across daylight saving.
- Archived jobs are left out, except from Completed jobs: tidying up finished work does not undo it.
- Only the business currency is added up; the page says so when other currencies exist.
- Money is null in the answer for managers and employees, so it never reaches their browser.
- For Today the chart shows the last 7 days, because one bar says nothing.
- When sample records exist, a notice says the figures include them.
