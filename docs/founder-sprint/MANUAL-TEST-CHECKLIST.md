# Manual test checklist

Only what the automated tests cannot know. About one hour. Use made-up names.

## Login, on the live site

- [ ] Log in with a real Auth0 test account.
- [ ] Reload the page: still logged in.
- [ ] Your business, jobs and customers from before are still there.
- [ ] Log out, and log in again: the same business.
- [ ] A wrong password shows Auth0’s message and lets you try again.

## On your own phone

Repeat on an iPhone and an Android phone if you can.

- [ ] Home page, menu and demo are easy to read and press.
- [ ] The bottom menu does not cover a button, and is not under the phone’s own bar.
- [ ] Camera: allow it, take three pictures, switch cameras, try the flash.
- [ ] Airplane mode: take a picture, close the page, open it again. It is still waiting.
- [ ] The pictures are **not** in the phone’s own photo library.
- [ ] Write an invoice with the keyboard open. The save button can be reached.
- [ ] Suggest jobs near me says that no job is close, unless you stand at a sample address.

## One working day

- [ ] Settings: add sample data.
- [ ] Add a made-up customer and a job for tomorrow. Find it in the calendar.
- [ ] Add a part with a price, set hours, mark the job completed.
- [ ] Create the invoice, print it to PDF, mark it as sent, record a payment.
- [ ] The dashboard shows the payment.
- [ ] Open one job in two windows and save both. The second is asked to reload.

## AI, Marketplace and Network

- [ ] Play the 2 a.m. call, and turn the request into a job from the Inbox.
- [ ] Play the dangerous call and read what the caller is told. Is it right for your area?
- [ ] Send a marketplace request, answer it for the fictional business, and check the 5%.
- [ ] Accept a connection, send a message, approve a referral, then block a business.
- [ ] Type a phone number in your public profile. It is refused.

## An employee

Sign-ups are off. First create a second test user in Auth0 with a verified `@example.com` address.

- [ ] Invite that address, and open the link in a private window.
- [ ] They see only My day and their own jobs, and no prices.
- [ ] Deactivate them. Their page stops working.

## Presentation

- [ ] Follow the [final checklist](FINAL-CHECKLIST.md), and go through `/demo?stop=1` to stop 14 on the computer and screen you will use.
- [ ] Read the [pitch](PITCH.md) aloud with a clock.
- [ ] Check the competitor pages again.

## Before anybody outside sees it

- [ ] Open each [photo source](../architecture/marketing-assets.md), and check the licence and the people in it.
- [ ] Have a lawyer read privacy and terms, and choose a contact address.
