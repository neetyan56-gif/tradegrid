# AI providers

No provider is connected. This describes the sockets they plug into.

| Interface (`apps/api/src/providerTypes.ts`) | Used for | Today | Worker secret later |
| --- | --- | --- | --- |
| `LanguageModel` | Understanding calls and messages, wording invoices | Simulated | `AI_LANGUAGE_KEY` |
| `VisionModel` | Describing a picture | Simulated | `AI_VISION_KEY` |
| `ReceiptReader` | Reading receipts | Simulated | `AI_RECEIPTS_KEY` |
| `SpeechToText` | Recordings and calls | Not connected | `AI_SPEECH_KEY` |
| `Telephony` | Phone calls | Not connected | `TELEPHONY_KEY`, `TELEPHONY_SIGNING_SECRET` |
| `MessageConnector` | Reading email and social messages; it cannot send | Simulated | Access given by each business |

The names are reserved, not set. Keys belong in Worker secrets and never reach the browser.

## One way in

Routes call a provider only through `useProvider` in `apps/api/src/providers.ts`:

1. **Simulation?** Credits are skipped completely.
2. **Set credits aside,** after checking the plan, the switch, the amount, the speed limit and whether this action was done before.
3. **Ask,** with a 15-second limit. A timeout, busy or unavailable service is tried up to three times. A refusal or a bad answer is not.
4. **Check the answer** against a strict schema. Unknown fields, verdicts and repair instructions are refused.
5. **Spend the credits,** or give all of them back after any failure.

Logs name the kind of fault, never the customer's words.

**What a provider receives:** the message with email addresses, phone numbers and links taken out, and the list of services. No customer name, address or account. A street address typed inside a message is not removed yet.

**Invoices:** the provider gets the recorded lines and may only reword them. An answer with another line, a missing line or a number that is not in the records is refused. Amounts never come from AI.

## Connecting a real one

1. The founder approves the company, its price, a monthly limit, and its rules on keeping data.
2. Write one adapter for the interface and choose it in `providersOf`.
3. Add the secret, and test with made-up data on staging.
4. For calls and video: consent wording and recording rules, which differ by province and state, and a tested way to reach a person in an emergency.

The speech, phone and message interfaces are a first draft. Expect small changes once a real company is chosen.

## Credits

`apps/api/src/credits.ts` is the only code that changes credits. Every step is one database batch with a unique key, so the same action or the same month cannot count twice, even at the same moment.

- **Renewal** needs no timer. The first visit after the month ends starts the new month, on the same day of the month (the 31st becomes the last day of shorter months). It uses the approved split and only runs for an active plan with a fixed amount; Enterprise is set per customer.
- **Nothing carries over,** and skipped months are not added later.
- **Other features' shares are protected.** A feature can use its own share and the shared pool.
- **At most 30 AI actions a minute** for each business.
- **Credits held by a crashed action** are given back after an hour.
