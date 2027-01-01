# XNK Coach feature list

State on 31 December 2026. Update this file when a feature goes live or a plan changes. Plan contents: [plan/](plan/README.md); phases: [README.md](README.md).

XNK Coach is live with booking, training, nutrition, progress, money and messages. Dietitians work on the owner's account.

## Coming next

| Feature | What it does | Who gets it | State |
| --- | --- | --- | --- |
| Dietitians, wave 1 | Dietitian login with PIN, assigning clients, client consent, full assessment form, food frequency form | Owner's account only | Live since 30 December 2026 ([PR 450](https://github.com/xnkzzxd/XNK/pull/450)) |
| Dietitians, wave 2 | Nutrition diagnosis, calorie method and targets per client, full-screen slides for the video call | Owner's account only | Live since 30 December 2026 ([PR 453](https://github.com/xnkzzxd/XNK/pull/453)) |
| Dietitians, wave 3 | Meal plan editor for 1 to 7 days, with fibre, sodium and sugar, templates, shopping list and PDF | Owner's account only | Live since 31 December 2026 ([PR 455](https://github.com/xnkzzxd/XNK/pull/455)) |
| Dietitians, own pages | Dashboard with what needs attention and what clients ate, Menu with templates and foods, Profil, and an own client page | Owner's account only | Live since 31 December 2026 ([PR 457](https://github.com/xnkzzxd/XNK/pull/457)) |
| Dietitians, wave 4 | Own foods and recipes, exchange units (penukar), menu rules, meal swaps with feedback, WhatsApp button for meal photos | Owner's account only | Live since 31 December 2026 |
| Dietitians, wave 5 | Up to 3 daily goals, regular check-in form, progress against targets | Owner's account only | Live |
| Dietitians, wave 6 | Nutrition packages, bundles with training, booking consultations with a Google Meet link, dietitian’s pay | Owner's account only | Live |
| Google Calendar | Sessions appear in the coach’s Google Calendar; the coach’s own events close those hours for clients | Owner’s account first, then coaches on Pro 30 and up | Built, off; waits for the Google project |


## Live for clients

What a client sees depends on the coach’s plan and on the features the coach has opened for them.

### Booking and sessions

- See free hours, book a session and move it (only the coach can cancel)
- Book a weekly series in one go
- Add a session to Google Calendar or the phone calendar
- Answer **Saya datang** on a session reminder
- Ask for leave (cuti) or for a different coach
- Join or start a group class

### Training

- See the program from the coach, make up to 10 own routines, browse ready programs
- Automatic program based on level, goal, days and equipment, with an entry test
- Live workout: sets, kg, reps, last time’s numbers, rest timer (also on the Android lock screen), new records
- Exercise library of 1,486 exercises, more than 400 with video, plus steps and a muscle map
- Swap an exercise for a similar one
- Log without signal; it is sent when the signal is back
- Download the program as a PDF or pictures

### Food (Gizi)

- Daily target for calories, protein, fat and carbs
- Daily menu from Javanese and Sundanese meals, with swaps and a shopping list
- Food diary, plus the coach’s note per day

### Progress

- Weight and 8 body measures with charts and a guide on how to measure
- Private progress photos
- Fitness tests, assessment results and a health form
- Level, streak, badges, monthly challenge and milestones
- Progress report as a PDF
- Baseline report (first data, targets, first steps) once the coach shares it
- Body scale numbers: fat, muscle, water, visceral fat; estimates marked ± without a scale
- Share cards for Instagram, as a picture or a short video

### Package and payment

- Sessions left, renew or buy a package
- See bills, the coach’s bank account and QRIS, and send proof of payment
- Invoice and receipt as a PDF

### Contact and account

- Notifications in the coach’s name with a picture: booked, moved or cancelled sessions, reminders, workout receipt, new program, new task (PR), food log, bills
- Announcements, tips and videos from the coach
- Rate a session and review a finished package
- WhatsApp button to the client’s own coach
- Profile card, accent colour, light and dark
- Download own data, ask for a correction, ask to delete the account

## Live for coaches

### Schedule

- Dashboard with the next session, today’s sessions, new bookings and clients who need attention. Each coach can switch cards on or off, change their order and hide money with an eye button
- Calendar for single sessions and series, with double bookings blocked
- Session length of 30 to 120 minutes and a break between sessions, per coach
- Working hours, days off, studio breaks and closed days
- Group classes

### Clients

- Client list with sessions left, search, sorting and one filter
- Client page with five tabs: Ringkasan, Progres, Latihan, Gizi, Data
- Hold a client (cuti, sakit, berhenti)
- Lock features per client or per package
- Assessment, fitness tests, health form, private notes and session notes
- Coach to-do list per client, and warnings such as a long gap without training
- Packages and prices, renewals, a fixed coach per client with change requests

### Training

- Whole-week program builder: pick several exercises, copy days or another client’s program, undo
- 30 ready templates, own templates, automatic program with level suggestions
- Log a workout for the client, with equipment settings and cues per exercise
- Import workout history from Hevy
- Send a program as a PDF or pictures
- Gym equipment list and own exercise names

### Nutrition and progress

- Calorie target, menu and food diary per client; log food for a client; leave a note per day
- Body measures, “Bentuk tubuh” chart, progress photos (view only)
- Progress report as a PDF
- Baseline report: a PDF of the client’s first data with meanings, targets and first steps (every plan; Free and Starter with the data they have)
- Body scale numbers per scale type, with estimates for clients without a scale (Pro 30 and up)

### Money (Keuangan)

- One short screen: money in, profit, unpaid, a monthly target, and an eye button that hides the amounts
- Bills, due dates, manual bills, payments, and proof of payment to accept or reject
- Invoices and receipts
- Expenses, including monthly ones
- Reports: profit over 12 months, 30-day cash forecast, client value, best-selling packages, coach share, CSV export

### Messages and promotion

- Ready-written WhatsApp reminders that the coach sends, in 12+ types
- Notifications with types to choose, quiet hours and a bell list
- Posters: free slots by day, week or month, promo, profile, testimonial, results
- Public coach page with packages, prices and free hours
- Client ratings and reviews with a report
- Announcements, tips and videos for clients

### Account and team

- Login with PIN or passkey; the app reopens where the coach left off
- Several coaches in one account, each with their own login, clients and money
- Live updates between coach and client
- Pay the XNK plan from the panel, promo codes, invite a coach for a free month
- First-steps guide for new coaches, Bantuan help page, Chat XNK on paid plans
- Download all data as Excel, handle clients’ data requests
- English version, other currencies, time zones, kg or lb and cm or in, USDA food list. The English screens open only for coaches who signed up in English

## Live for the owner

- **XNK HQ:** all coaches, plans and custom plans, free access, discounts, promo codes, payments and proofs, invites, banners
- **HQ follow-up:** WhatsApp chat templates, private notes per coach, inactive coaches, use per coach, money charts
- **HQ system health:** errors, backups, automatic jobs, versions, usage, notification delivery
- **Content Manager (konten.xnkcoach.id):** calendar, AI writer, carousel and poster designs, research paper database, photos and memes, background remover
- **Public site (xnkcoach.id):** landing page in Indonesian and English, prices, sign-up with a 14-day Pro trial, coach search and city pages, five feature pages, help, terms and privacy
- **Download page and apps:** XNK Coach, XNK (client), XNK Panel, XNK HQ, XNK Konten, Coach Vinna and Vinna. Android, Windows and Mac; iPhone installs through Safari
- **Demo page:** a sample panel and client app that reset on reload

## What each plan has

The owner's account has everything, without limits.

|  | Free | Starter | Pro 30 | Pro Unlimited | Studio |
| --- | --- | --- | --- | --- | --- |
| Price per month | Rp 0 | Rp 99.000 | Rp 249.000 | Rp 399.000 | Rp 699.000 |
| Active clients | 3 | 10 | 30 | No limit | No limit |
| Coaches | 1 | 1 | 1 | 1 | 5, extra Rp 99.000 each |
| Booking, schedule, packages, public page | ✓ | ✓ | ✓ | ✓ | ✓ |
| Workout logger, program per client, 30 templates | ✓ | ✓ | ✓ | ✓ | ✓ |
| Weight and body measures | ✓ | ✓ | ✓ | ✓ | ✓ |
| Bills, proof of payment, free-slot posters | ✓ | ✓ | ✓ | ✓ | ✓ |
| WhatsApp reminders | — | Sessions and booking | All types | All types | All types |
| Nutrition | — | — | ✓ | ✓ | ✓ |
| Automatic program, own templates, program as PDF | — | — | ✓ | ✓ | ✓ |
| Photos, assessment, session notes, ratings, PDF report | — | — | ✓ | ✓ | ✓ |
| Expenses, profit, invoices, reports | — | — | ✓ | ✓ | ✓ |
| Share cards, Info & tips | — | — | ✓ | ✓ | ✓ |
| Several coaches, own logins, classes, coach share | — | — | — | — | ✓ |

## Ideas without a date

These are old notes in the project files. Nobody is building them, and the owner has not approved them.

- “Tidak hadir” (no-show) status with a rule for the session
- Waiting list for full hours
- Client goal date with pace
- Follow-up message one day after a trial session
- Finding a substitute coach when a day off clashes with sessions
- Certificate expiry reminder, intro video, coach level badge
- Calendar link per coach
- Video version of posters

Real deletion of a client’s data is built but switched off until the owner approves the first one. Clients can already send the request.

## Not planned, by the owner's choice

- App Store, Play Store and Microsoft Store
- WhatsApp API or gateway
- Watching a client’s sets live
- Coach page editor
- Coach’s own name and logo on the installed client app
