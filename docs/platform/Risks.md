# Phase V Risks

| # | Risk | What we do |
| --- | --- | --- |
| K1 | **The adapters behave slightly differently from Google** (dates, empty cells, number formats, `getLastRow`, lock timing), so an answer changes and a screen looks different. | Run the full test suite and the browser check against the real adapters in CI; `verify-tenant` compares 40 real answers on both systems before every cutover; pixel diff on every PR. |
| K2 | **Whole-sheet reads over the network are slow** (Worker in Jakarta, database in Singapore, ~20–30 ms a query). | Load each sheet once per request (the code already memoizes), batch writes into one transaction, cache in KV with the existing versioned keys. Measure in Wave 2; rewrite hot reads in SQL in Wave 6. |
| K3 | **Data lost at a cutover** (a write lands during the copy). | The old system is read-only during the copy (`hubReadonly`); counts and checksums must match before switching; the coach's Sheet keeps the nightly copy. |
| K4 | **People get logged out or lose the home-screen icon** with the new domain. | Token handoff in the URL fragment from the redirect page; old addresses keep redirecting for at least 12 months; the hint to add the new icon shows once. |
| K5 | **Push stops for a while** after a coach moves (subscriptions belong to the old address). | Ask once on the new address; keep the WhatsApp reminder lists as they are (they never depended on push). |
| K6 | **Workers CPU limit** on a very heavy call (finance page for a big coach, PDF report data). | Paid plan allows up to 5 min; set 60 s; measure the slowest calls in Wave 2. |
| K7 | **Email provider** deliverability or a new domain setup (SPF/DKIM). | Set up DNS records in T-3030; keep Telegram as it is; email digests stay off by default like today. |
| K8 | **Solo maintenance** of a second system during the move. | Both systems run the **same code**, so one fix serves both; the Apps Script deploy stays as it is until Wave 7. |
| K9 | **Free Supabase projects pause after a week without use** while testing. | The test coach is used daily by CI; the owner's real data moves only after the upgrade to Pro (D9). |
| K10 | **Cost creep**: Supabase Pro ~USD 25 + Workers USD 5 + email + domain, more as coaches grow. | Compare against the coach plan income in XNK HQ before each hub wave. |
| K11 | **Google changes or limits the export** used at cutover. | The export functions already exist and are tested (`hubExport`, `exportMyData`); the copy tool can also read the spreadsheet as `.xlsx` as a fallback. |
