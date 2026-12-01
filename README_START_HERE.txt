TCS TOWING QUOTES - ONLINE QUOTE SYSTEM (Version 1.0, pack REV1)
==================================================================

WHAT THIS IS
A mobile-friendly web app (installs on the phone like an app) to build a towing quote anywhere,
save it online, make the PDF and send it to the customer by WhatsApp or email. The customer gets a
link where they can view, download, accept or decline.
Data is kept in your own Neon PostgreSQL database (separate tcsq_ tables). Sign-in is Google.

WHAT IS IN THIS PACK
  web/            The app (upload this to your web address). Open config.js - the deploy script fills it in.
  neon-function/  The API (runs as its own Neon Function: tcsquoteapi). Does not touch the Marketplace.
  database/       TCSQ_SCHEMA.sql - the tables (the deploy script runs it for you).
  scripts/        RUN_DEPLOY.bat  and  RUN_TEST.bat
  docs/           01_DEPLOYMENT_GUIDE.md   <- follow this first
                  02_USER_MANUAL.md        <- for you and your staff
                  03_TEST_REPORT.md        <- what was tested, and what was NOT
  tests/          The automated tests that were run (optional, for developers)

QUICK START (about 30 minutes)
  1. Read docs/01_DEPLOYMENT_GUIDE.md and do steps 1 to 6.
  2. Sign in on your phone, open Settings, fill in your real company details and prices.
  3. Add your staff under Users.
  4. Do the "first-run checklist" in the guide BEFORE sending a real quote to a real customer.

IMPORTANT HONESTY NOTE
The app was tested in a browser against a test copy of the API. It has NOT yet been run against your
live Neon database, real Google sign-in, the real map service, or a real WhatsApp share. The first-run
checklist in the guide is how you confirm those four things. See docs/03_TEST_REPORT.md.

NOT IN VERSION 1.0 (planned next stage)
Jobs, invoices, payments, expenses, tax reports, quotes emailed by the server with the PDF attached,
PDF copies stored online, automatic Google Drive backup. Today: quotes, customers, PDF, sharing,
customer accept/decline, backup/export (JSON and CSV for the accountant).
