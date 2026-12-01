# TCS Quote - Test Report (Version 1.0)

## Summary
All automated checks below passed. They were run against a **test copy** of the environment, not your live Neon database. Section 3 lists exactly what has *not* been proven yet.

## 1. What was run
| Test | What it covers | Result |
|---|---|---|
| `tests/calc.test.js` | Price rules: worked example R450 + 86 km x R18 + R350 + R120 + 15% VAT = **R2,838.20**; km legs, surcharge, minimum charge, waiting, extras, discount cap, cents rounding, comma decimals, 2,000 random quotes; the app and API use the identical calculation | Pass |
| `tests/api.test.mjs` | 67 checks of the real API code and SQL: login allow-list, owner/staff rights, settings, quote creation, server recalculates totals (client cannot dictate them), numbering, duplicate-proof offline retry, locking of sent quotes, share link, public view hides banking/ID numbers/staff emails, customer accept/decline, expiry, revise and supersede, draft delete/restore, search/filters, stats, CSV (formula-injection safe), backup, distance (stubbed map), disabled user locked out, logout | Pass |
| `tests/pdf.test.js` | PDF built in the browser library: single page, multi-page, draft watermark, long text, special characters; HTML preview escapes hostile text | Pass (PDF pages inspected visually) |
| `tests/e2e.py` | 44 checks in a real Chromium browser (phone and desktop sizes): sign-in, settings, the 4-step quote flow, live totals, distance, WhatsApp/email links, PDF download and its text, customer link in a separate browser (no banking details), accept, staff see acceptance, list search, customer search, offline draft then automatic upload, app opening offline, revise, customers page, delete/restore draft, CSV download, staff restrictions, session expiry | Pass, no console errors |

## 2. How the test copy differs from live
- The API code ran on a **SQLite-backed stand-in for Neon PostgreSQL** and a stand-in for the `hono` package. The SQL was written to work on both, and the test refuses mismatched query parameters, but PostgreSQL itself has not run it.
- Google sign-in was replaced by a test button; the real token check (`jose` + Google keys) is the same code pattern your Marketplace admin already uses.
- Map services (OpenStreetMap geocoding and OSRM routing) were replaced by fixed answers.

## 3. NOT yet proven - confirm with the first-run checklist
1. **Live Neon:** the first real run of the schema and queries on PostgreSQL. `RUN_TEST.bat` and creating a first quote prove this.
2. **Real Google sign-in** from your web address (needs the Google origin added).
3. **Real distance estimates:** accuracy of OpenStreetMap/OSRM for your area. The estimate is shown with the addresses it found so a person can check it. The free public OSRM server is a demonstration service with no guarantee; for heavy daily use a paid routing key should replace it.
4. **Phone behaviour:** the WhatsApp hand-off, the *Share PDF* sheet (depends on the phone/browser), installing to the home screen, and printing on a real printer were not tested on real Android/iPhone devices.
5. **Scripts:** the PowerShell deploy/test scripts follow the pattern of your existing Marketplace deploy script but were not executed here.
6. **Logo/branding:** the home-screen icon is a simple placeholder; replace `web/icons` with the real TCS logo files.

## 4. Known limits of Version 1.0
- Email opens your email app with a prefilled message; it is not sent by the server with the PDF attached (that needs an email-sending service account).
- The PDF is generated on demand from the locked quote record (it is identical every time), not stored as a separate file.
- Offline: drafts only. Finalising and sharing needs signal.
- Not built yet: jobs, invoices, payments, expenses, tax-year reports, customer statements, automatic Google Drive backup, quote deposits, public holiday calendar (the surcharge is chosen by the person).
- Prices and company details are **empty by design** and must be entered in Settings. Nothing in the app invents TCS prices.

## 5. Re-running the tests (developers)
Needs Node 22+ and Python with Playwright:
```
node tests/calc.test.js
node tests/harness/build-api.mjs && node --no-warnings tests/api.test.mjs
node tests/pdf.test.js
node --no-warnings tests/harness/serve.mjs &   (then)   python tests/e2e.py
```
(`tests/harness` holds the stand-ins described in section 2. The paths in `build-api.mjs`, `pdf.test.js` and `e2e.py` point at the sandbox where they were written; adjust them for your machine.)
