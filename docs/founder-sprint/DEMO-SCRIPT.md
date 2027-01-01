# Demo script

Two ways to show TradeGrid. Practise both.

| | Guided demo | The real app |
| --- | --- | --- |
| Where | `/demo?stop=1` on the website | Your own test business with sample data |
| Login | None, only the site password | Auth0 test account |
| Can it fail? | Hardly. Everything is in the browser, and nothing is saved | It needs the internet, the login and the database |
| Use it for | The stage | Questions afterwards |

**The guided demo does not use paid AI, cloud storage, phone calls or the database.** Press **Start over** to reset it.

## Ten minutes before

1. Open the site and enter the site password, so the browser remembers it.
2. Open `/demo?stop=1` in one tab.
3. In a second tab, log in to your test business. In Settings, add sample data if it is missing.
4. Zoom so that the back row can read it, about 125%. Turn off notifications.
5. Have the [screenshots](screenshots) open in a folder, in case the internet fails.

## Five minutes, guided demo

| Time | Stop | Do | Say |
| --- | --- | --- | --- |
| 0:00 | 1 The website | Open `/demo?stop=1` | “This is a fictional plumbing company. Nothing you see is a real customer.” |
| 0:20 | 2 Manage, connect and grow | Next | “Managing works today. Connecting and growing are simulated.” |
| 0:40 | 3 Set up for your trade | Next, choose a trade | “A plumber and a roofer do not need the same settings.” |
| 1:00 | 4 The owner’s morning | Next | “Money, jobs and today’s visits. Employees never see the money.” |
| 1:25 | 5 One job | Next, mark it completed | “Hours, parts, notes and photos are on one job.” |
| 1:50 | 6 Camera | Next, take a picture | “The photo goes to the job, not to the worker’s holiday pictures.” |
| 2:10 | 7 The employee’s app | Next | “The same job, as the worker sees it. No prices.” |
| 2:30 | 8 Invoice | Next | “The invoice was writing itself during the job. The owner checks and sends it.” |
| 2:55 | 9 AI Receptionist | Next, play the call, create the job | “This call is a script, not a phone. Look at what it leaves: a request. Nothing is booked until I say so.” |
| 3:30 | 10 Live Vision | Next, show one observation | “It says what it sees. It never says it is safe.” |
| 3:50 | 11 Marketplace | Next, accept the request | “A fictional customer. The 5% commission is arithmetic. No money moves.” |
| 4:15 | 12 Network | Next, accept the referral | “A heating company passes on a plumbing job. The customer’s name is not shared.” |
| 4:35 | 13 Pricing | Next | “There is a free plan. Nothing can be bought yet.” |
| 4:50 | | Stop | “We are looking for the first businesses to try this on real work.” |

## Ten minutes, the real app

Use this only if you have logged in successfully on the same day.

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Dashboard | “This is saved data. The Sample label means fictional.” |
| 0:45 | New job, with a new customer, tomorrow morning, assign a worker | “Thirty seconds, while the customer is on the phone.” |
| 2:00 | Calendar, day view | “There it is.” Move between week and month |
| 2:45 | Open the job. Add a part with a price. Set the hours | “The worker can do this from the site, without seeing prices.” |
| 3:30 | Camera: take a picture of something on the table | “On this test site photos stay on this device. Shared storage is built but not switched on.” |
| 4:15 | Mark the job completed, then Create invoice | “The hours and the part are already there.” |
| 5:15 | Save, mark as sent, record a payment | “I write down a payment. TradeGrid does not take money.” |
| 6:00 | Back to the dashboard | “The figures follow the records.” |
| 6:30 | AI Receptionist, the 2 a.m. call | “Simulated caller, real rules and my real calendar.” |
| 7:30 | Inbox, turn the request into a job | “Calls, marketplace and referrals all wait here.” |
| 8:15 | Marketplace, open a service | “All fictional businesses.” |
| 8:45 | Network, accept a connection | “This is the part I most want to test with real trades.” |
| 9:15 | AI Receptionist, the dangerous call | “Gas means: get out and call for help. Fixed rules, not AI.” |
| 9:45 | Stop | The ask |

## When something goes wrong

| Problem | Do this |
| --- | --- |
| Login fails | Say “I will show the same path in the demo” and open `/demo?stop=4`. Do not fix it on stage |
| The site asks for the password again | User name `tradegrid`, then the site password |
| The camera does not start | Use the demo’s camera at `/demo?stop=6` |
| No internet | Show the screenshots in order |
| You pressed the wrong thing | In the demo: **Start over** |
| Somebody asks for something that is not there | “Not yet.” Then see [LIMITATIONS](LIMITATIONS.md) |
