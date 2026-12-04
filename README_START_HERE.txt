TCS TOWING QUOTES - REV5 CUSTOMER QUOTE DISPLAY AND BANKING

NEW IN THIS PACK
- Settings > Banking details: more room on the PDF, with optional payment reference.
- Settings > Quote document: default display mode (Simple, Detailed or Custom).
- New quote > Charges and Review & send: select Simple, Detailed or Custom.
- Simple shows the transport service and total, without kilometres or the rate per km.
- Detailed shows all cost lines and km.
- Custom lets you tick the charges to show; remaining amounts are grouped so the subtotal and VAT still reconcile.
- The internal quote calculation and total are unchanged.
- The selected mode is saved with each quote. The public link does not expose hidden line-item prices or banking details in its API response.
- Existing issued quotes without a saved display mode retain Detailed to preserve their old appearance.
- The customer link still excludes bank details. Only staff PDFs show banking details when enabled in Settings.

DEPLOY
1. Upload the complete pack to the quotes GitHub repo and wait for GitHub Actions success.
2. Run scripts\RUN_DEPLOY.bat from this REV5 folder to update the Neon API.
3. Reload the website (Ctrl+F5), then open Settings to fill Banking details and choose the default quote display.
4. Test one draft PDF and one customer share link before sending real quotes.

All existing maps, Google login, customers, quote workflows and files are retained.
TCS TOWING QUOTES - ONLINE QUOTE SYSTEM (Version 1.0, pack REV4)
==================================================================

WHAT THIS IS
A web app (installs on the phone like an app) to build a towing quote anywhere, save it online, make the
PDF and send it to the customer by WhatsApp or email. The customer gets a link to view, download, accept
or decline. Data is kept in your own Neon PostgreSQL database (separate tcsq_ tables). Sign-in is Google.

WHAT IS NEW IN REV4 - CLICK ON THE MAP
 - Route section has a map you can click: set A (pickup) and B (destination) by clicking or tapping the place,
   or type an address and press Find (or Enter) and choose from the list. 'Use my location' sets your GPS position.
   When A and B are both set, the distance and the route line are worked out by themselves.
 - Drag the map to move it; + / - or double-click to zoom.
 - IMPORTANT: run scripts\RUN_DEPLOY.bat once after uploading (press Enter twice). Find and the address of a
   clicked point need the updated API; until then they show an error. Typing km by hand always works.

WHAT WAS NEW IN REV2 (desktop layout, as in the mockup, and the TCS logo built in)
 - The TCS Towing logo is built into the app: header, sign-in page, live preview, customer page and every PDF.
   A logo chosen in Settings still wins; remove it there and the built-in one comes back.
 - Header bar with your logo (Settings), date/time and the signed-in user; status bar at the bottom.
 - Wide screens (1100 px and up): Customer, Vehicle, Route and Pricing on ONE page, with a LIVE
   quotation preview on the right that updates as you type. Print and PDF preview buttons on it.
 - Route map after "Calculate distance": route line, A and B pins, km and time (OpenStreetMap).
   Needs the API to be re-deployed once (RUN_DEPLOY.bat) - until then the app works as before, without the map.
 - Phones keep the 4-step layout. Narrowing the window switches layouts without losing what you typed.
 - Fixed deploy script (no more EBUSY error; asks you to sign in to Neon when the login has expired).
 - The pack now carries your live settings: API address, new Google Client ID, the three owner e-mails,
   the GitHub Pages workflow and the CNAME file.

WHAT IS IN THIS PACK
  web/            The app (published by the GitHub workflow). config.js already has your API address.
  neon-function/  The API (Neon Function: tcsquoteapi). Does not touch the Marketplace.
  database/       TCSQ_SCHEMA.sql - the tables (safe to run again).
  scripts/        RUN_DEPLOY.bat  and  RUN_TEST.bat
  .github/        pages.yml - publishes the web folder to GitHub Pages.   CNAME - your web address.
  docs/           01_DEPLOYMENT_GUIDE.md, 02_USER_MANUAL.md, 03_TEST_REPORT.md
  tests/          The automated tests that were run (optional, for developers)

TO UPDATE YOUR LIVE SYSTEM (about 10 minutes)
  1. Upload the contents of this pack to the GitHub repo 'quotes' (same way as before; replace files).
     Wait for the green tick under Actions.
  2. Double-click scripts\RUN_DEPLOY.bat (press Enter twice to accept the defaults). Wait for SUCCESS.
     This updates the API so that the map can show the route line. The web app itself already works without it.
  3. Press Ctrl+F5 on https://quotes.tcstowing.co.za and open New quote on a PC.

HONESTY NOTE
Tested in a real browser at desktop and phone sizes against a test copy of the API (see docs/03_TEST_REPORT.md).
NOT yet seen working by me: the live map tiles from OpenStreetMap, your live Neon database after this update,
WhatsApp/Share-PDF on a real phone. The map tiles load from tile.openstreetmap.org (a free community service).

NOT IN VERSION 1.0 (planned next stage)
Jobs, invoices, payments, expenses, tax reports, quotes e-mailed by the server with the PDF attached,
automatic Google Drive backup.
