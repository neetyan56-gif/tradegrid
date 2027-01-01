# AI credit allocations

Rates: inbox 1 per message, invoice 2, receipt scan 4, receptionist 14 per minute, Live Vision 18 per minute.

All three splits are stored in `plan_trade_allocations`, applied when a business is created, and checked by tests. Only features the business turns on get their share; the rest stays in the shared pool. Businesses created before migration 0005 keep the split they had.

## Approved: Essential (1,480 credits)


| Trade | Receptionist min | Vision min | Receipts | Invoices | Inbox | Credits |
|---|---:|---:|---:|---:|---:|---:|
| Plumbing | 50 | 10 | 50 | 100 | 200 | 1,480 |
| Electrical | 40 | 10 | 75 | 120 | 200 | 1,480 |
| HVAC | 60 | 5 | 40 | 95 | 200 | 1,480 |
| Roofing | 20 | 0 | 150 | 200 | 200 | 1,480 |
| Construction | 20 | 0 | 150 | 200 | 200 | 1,480 |
| Landscaping | 40 | 0 | 80 | 200 | 200 | 1,480 |

## Approved: Starter (240 credits)

Receptionist and Live Vision are not on this plan. Each figure keeps the Essential proportions, rounded to whole units.

| Trade | Receptionist min | Vision min | Receipts | Invoices | Inbox | Credits |
|---|---:|---:|---:|---:|---:|---:|
| Plumbing | 0 | 0 | 20 | 40 | 80 | 240 |
| Electrical | 0 | 0 | 25 | 40 | 60 | 240 |
| HVAC | 0 | 0 | 15 | 45 | 90 | 240 |
| Roofing | 0 | 0 | 30 | 40 | 40 | 240 |
| Construction | 0 | 0 | 30 | 40 | 40 | 240 |
| Landscaping | 0 | 0 | 20 | 50 | 60 | 240 |

## Approved: Business (3,320 credits)

Same method.

| Trade | Receptionist min | Vision min | Receipts | Invoices | Inbox | Credits |
|---|---:|---:|---:|---:|---:|---:|
| Plumbing | 110 | 25 | 110 | 220 | 450 | 3,320 |
| Electrical | 90 | 25 | 160 | 260 | 450 | 3,320 |
| HVAC | 135 | 10 | 90 | 215 | 460 | 3,320 |
| Roofing | 45 | 0 | 335 | 450 | 450 | 3,320 |
| Construction | 45 | 0 | 335 | 450 | 450 | 3,320 |
| Landscaping | 90 | 0 | 180 | 445 | 450 | 3,320 |

Credits start again each month with the same split; see [Credits](ai-providers.md#credits).

Free credits are one shared pool. Enterprise is agreed per customer.
