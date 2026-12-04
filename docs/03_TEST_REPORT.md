# TCS Quote - Test Report (Version 1.0, pack REV4: clickable map + Find)

## Summary
Every automated suite below passed. They run against a **test copy** of the environment, not your live Neon database and not real Google, WhatsApp or OpenStreetMap servers. Section 3 lists what has *not* been seen working yet.

## 1. What was run (REV2)
| Suite | What it covers | Result |
|---|---|---|
| `tests/calc.test.js` | Price rules; worked example R450 + 86 km x R18 + R350 + R120 + 15% VAT = **R2,838.20**; km legs, surcharge, minimum charge, waiting, extras, discount cap, cents rounding, 2,000 random quotes; app and API use the identical calculation | Pass |
| `tests/api.test.mjs` | **76 checks** of the real API code and SQL: login allow-list, owner/staff rights, settings, quotes, server recalculates totals, numbering, offline-retry safe, locking of sent quotes, customer link (no banking details / ID numbers / staff e-mails), accept/decline, expiry, revise/supersede, delete/restore, search, stats, CSV (formula-injection safe), backup, **route line for the map (downsampled to 140 points), address search with choices, address of a clicked point, distance from map points, refusal of bad points**, disabled user locked out | Pass |
| `tests/pdf.test.js` | PDF: one page, multi-page, draft watermark, long text, special characters; HTML preview escapes hostile text | Pass |
| `tests/e2e.py` | **44 checks** in Chromium at phone size: sign-in, settings, 4-step quote, live totals, distance, WhatsApp/e-mail links, PDF, customer link in a separate browser, accept, offline draft + auto-upload, offline app start, revise, customers, delete/restore, CSV, staff limits, session expiry, desktop smoke test | Pass |
| `tests/e2e_map.py` | **28 checks** (desktop and phone/touch): Find with several results -> choose; single result used at once; Enter = Find; not-found message; click/tap sets B at the right place (checked independently against map maths, within ~1-2 screen pixels); clicked point gets a short readable address; distance worked out by itself from the two points; route line + pins fitted on screen; zoom button; dragging moves the map without setting a point; typing a new address removes the stale pin and route; total updates | Pass |
| `tests/e2e_desktop.py` | **26 checks** in Chromium at 1500 px: header (brand/logo, date/time, user), status bar, one-page form, **live preview updates while typing**, **map with route line + A/B pins**, **map tile maths verified independently**, R2,838.20 in bar and preview, stepper scrolling, PDF preview download, Review & send, finalise, switching to phone width and back without losing data | Pass |

No browser console errors in any suite. The built-in logo was checked inside the real app (header, sign-in page, Settings preview, live preview, customer page, phone header) and in a PDF downloaded from the customer page. Test screenshots are in `docs/screens/` (the map there shows plain grey test tiles, not real map tiles).

## 2. How the test copy differs from live
- The API ran on a SQLite stand-in for Neon PostgreSQL and a stand-in for the `hono` package. The test refuses mismatched query parameters, but PostgreSQL itself has not run the REV2 code.
- Google sign-in was a test button; map services (OpenStreetMap geocoding, OSRM routing and the map **tiles**) were fixed test answers.

## 3. NOT yet proven
0. **The new map with real OpenStreetMap tiles and the real search/reverse service** - in the tests the tiles were plain test images and the search answers were fixed. The free OpenStreetMap services ask for light use (search only on a button press - which is how it is built) and may be slow or refuse sometimes. - confirm with the first-run checklist
1. **Real map tiles.** The tile positions are computed correctly (checked independently), but images from `tile.openstreetmap.org` were never loaded here. Some company networks block that address; the km and the route line still work then.
2. **Live Neon after this update** - run `RUN_DEPLOY.bat` once; `RUN_TEST.bat` and a first quote prove it.
3. **Accuracy of the free distance service** for your area (it always shows the addresses it found, so a person can check).
4. **Phones:** WhatsApp hand-off, *Share PDF*, installing to the home screen and a real printer were not tested on real devices. The desktop preview at 56% zoom uses the browser `zoom` property (Chrome, Edge, Safari and Firefox 126+).
5. **PowerShell scripts** follow your existing deploy pattern but were not executed here (no PowerShell in the test environment).

## 4. Things seen during testing
- Three early failures were caused by the **test setup**, not the app: a test server from an earlier run kept its saved settings; one check had a fixed port number; and the test sandbox has no internet, so the Google script delayed page loading. All three are fixed (each suite now has its own server port and external Google is blocked in tests).
- One browser run once timed out opening the customer link page and passed on repeat (3 further runs in a row). The cause was not found; if it ever happens in daily use, reload the page.

## 5. Known limits of Version 1.0
- E-mail opens your e-mail app with a prefilled message (no server-side e-mail with the PDF attached).
- PDF is generated on demand from the locked quote (identical every time), not stored as a file.
- Offline: drafts only. Finalising and sharing needs signal.
- Not built yet: jobs, invoices, payments, expenses, tax reports, customer statements, automatic Google Drive backup.
- Prices and company details are empty by design - enter them in Settings.
- Not copied from the mockup: the tow-truck photo in the side menu and the "Database: ... (Local)" status text (this is an online system, not a local file). The mockup's Jobs, Invoices, Payments, Expenses, Reports menu items are the next stage.

## 6. Re-running the tests (developers)
Needs Node 22+, Python with Playwright and Pillow, and `pdftotext`: `sh tests/run_all.sh` (the paths to Chromium and to `pdf-lib` inside `build-api.mjs`, `pdf.test.js` and `e2e*.py` point at the sandbox where they were written; adjust them for your machine).


## REV5 checks
- Quote display: Simple, Detailed and Custom rendered to both HTML and real PDF with unchanged total R2,838.20.
- Custom groups unchecked charges and retains the correct subtotal.
- Staff PDF shows configured banking details and payment reference.
- Public quote document excludes banking details. Public API removes hidden item amounts and km in Simple/Custom.
- Browser test: Settings banking reference saved; Simple default; switching to Detailed and Custom updates the live preview.
- 76 API checks, 44 phone checks and existing PDF/calculation tests passed.
- Existing desktop E2E test expects Detailed as its default and therefore needs adaptation; it was not counted as fully passing under REV5.
- The live Neon deploy and real customer sign-in were not performed here.
