# Phase AO: six apps (T-3550…T-3554)

Status: **live** (2026-12-24, PR 386; release steps and way back: [Release.md](Release.md)). Built after [Phase AN, the coach fixes](../coachfix/README.md), so every app opens the improved screens.

## Decisions (Zan, 2026-12-23)

| # | Decision |
| --- | --- |
| O1 | Six apps: Coach, Client, Owner/Developer, Content Manager, Coach Vinna, Vinna Client. |
| O2 | iPhone: Home Screen web app only. No App Store, no Apple account. |
| O3 | Android and Windows: direct downloads only. No Play Store, no Microsoft Store. This replaces W22 in [world/](../world/README.md). |
| O4 | Mac: direct download, unsigned, so macOS warns on first open (follows from O2). |
| O5 | Vinna's two apps are the same app with Vinna's name and icon, opening coachvin.my.id. No own style or features. |
| O6 | Owner app = XNK HQ plus a system health page. |
| O7 | Content Manager = XNK's own social media **and** the content inside the apps. |
| O8 | Zan uses it now, a helper later. The helper must never see coach, client or money data. |
| O9 | The app prepares a post and reminds; Zan posts by hand. No social account is connected. |
| O11 | Content Manager: konten.xnkcoach.id; networks Instagram, TikTok and Threads. |
| O10 | Tips Zan publishes show at once to **all coaches and all clients**, also clients of other coaches. |

## The apps

All are thin shells around web pages, so a web release updates all of them. New files needed: **14** (marked +).

| App | Opens | Android | Windows | Mac | iPhone |
| --- | --- | --- | --- | --- | --- |
| Client "XNK" | app.xnkcoach.id | ready | ready | ready | Home Screen |
| Coach "XNK Coach" | coach.xnkcoach.id | ready | + | + | Home Screen |
| Owner "XNK HQ" | xnkcoach.id/adminxnk | + | + | + | Home Screen |
| Content "XNK Konten" | konten.xnkcoach.id | + | + | + | Home Screen |
| "Coach Vinna" (coach) | coachvin.my.id | + | + | + | Home Screen |
| "Vinna" (client) | coachvin.my.id/klien/ | + | + | + | Home Screen |

"XNK Panel" (Zan's own coaching panel) keeps working as it is. The names in quotes are working names; Zan confirms them with the icons.
Vinna's apps are "Coach Vinna" (coach) and "Vinna" (client; also its Home Screen name on coachvin.my.id). The list the builds use is `android/apps.json`.

## Tasks

| Task | File | Depends on | Claude model | Effort |
| --- | --- | --- | --- | --- |
| T-3550 Build the missing apps | [T-3550-app-builds.md](T-3550-app-builds.md) | Phase AN | Sonnet 5.6 | high |
| T-3551 Download page and iPhone guide | [T-3551-download-iphone.md](T-3551-download-iphone.md) | T-3550 | Sonnet 5.6 | medium |
| T-3552 System health in XNK HQ | [T-3552-owner-health.md](T-3552-owner-health.md) | — | Sonnet 5.6 | high |
| T-3553 Content Manager: social media | [T-3553-content-social.md](T-3553-content-social.md) | — | Opus 5.6 | high |
| T-3554 Content Manager: content in the apps | [T-3554-content-in-app.md](T-3554-content-in-app.md) | T-3553 | Opus 5.6 | high |

- [x] T-3550 (live 2026-12-24) · [x] T-3551 (live 2026-12-24) · [x] T-3552 (live 2026-12-24) · [x] T-3553 (live 2026-12-24) · [x] T-3554 (live 2026-12-24)

Then T-3180 pick-who-stays ([platform/TODO.md](../platform/TODO.md)), then Phase AM Wave 6+ ([world/](../world/README.md)).
Way of working, screen rules and approval: the same as in [coachfix/README.md](../coachfix/README.md), with the release branch `claude/six-apps`.

## Access needed from Zan (asked once)

| What | For | State |
| --- | --- | --- |
| Chrome signed in to Firebase | Four new Android app IDs (T-3550) | done 2026-12-23, Chrome is no longer needed |
| Environment "XNK dan portal klien (cek situs hidup)" in Project settings | Checking live sites | asked |
| Script C and Post 4 (week 2 marketing kit) | T-3506, T-3553 | received 2026-12-23 |
| Vinna logo | T-3550 | there is none; today's icons are used |
| Yes to new `hq_content*` tables on production | T-3553, T-3554 | asked with its screenshots |
| GitHub, Supabase, Cloudflare, app signing key | everything else | in place |

Later: [T-3680 reopen where you left, stay logged in](T-3680-reopen.md) (2026-12-25).

[T-3685 send the client app](T-3685-send-client-app.md) (2026-12-31).
