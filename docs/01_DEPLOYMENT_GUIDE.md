# TCS Quote - Deployment Guide

Time needed: about 30 minutes. You need: Windows PC with **Node.js 20+**, a **GitHub** login that can create repositories (account `arltowing`), a **Neon** login (the one you used for the Marketplace), access to the **DNS** of `tcstowing.co.za`, and access to the **Google Cloud Console** that owns the Marketplace sign-in.

Everything here is separate from the Marketplace: its own function (`tcsquoteapi`), its own tables (`tcsq_...`), its own web address.

## Step 1 - Choose the web address
Recommended: `https://quotes.tcstowing.co.za`. Use this address everywhere below.

## Step 2 - Allow the address in Google sign-in
1. Open Google Cloud Console - **APIs & Services - Credentials**.
2. Open the **OAuth 2.0 Client ID** that the Marketplace admin sign-in uses (the Client ID starts with `322626588102-qmaia9f7...`).
3. Under **Authorised JavaScript origins** click **Add URI** and add `https://quotes.tcstowing.co.za`. Save.
   (It can take a few minutes to start working. If sign-in later shows `origin_mismatch`, this step is the cause.)

## Step 3 - Deploy the API and database
1. Unzip this pack to a short path, for example `C:\TCS_Quote`.
2. Double-click `scripts\RUN_DEPLOY.bat` and type your web address from step 1.
3. If a browser opens for Neon, sign in. Wait for **SUCCESS**.
   The script creates the `tcsq_` tables, deploys the function `tcsquoteapi` and writes its address into `web\config.js`.
   It also creates the first owner: **janes.vanwyk@gmail.com**.
4. Double-click `scripts\RUN_TEST.bat`. It must say *API checks passed* and *Protected routes refuse anonymous requests (401)*.

## Step 4 - Publish the web app
1. On GitHub create a new repository, for example `arltowing/quotes` (public repositories are needed for free GitHub Pages).
2. Upload **the contents of the `web` folder** (index.html, q.html, app.js ... and the `icons` and `vendor` folders) - not the folder itself.
3. Repository - **Settings - Pages**: deploy from branch `main`, folder `/ (root)`.
4. Custom domain: enter `quotes.tcstowing.co.za`, tick **Enforce HTTPS** once it becomes available.
5. In your DNS add a **CNAME** record: name `quotes`, value `arltowing.github.io`.
   Any other static host (Netlify, Cloudflare Pages, your own server) also works - the address just has to match step 1.

Do not upload `neon-function\.env.local` or `node_modules` anywhere.

## Step 5 - First sign-in
1. Open `https://quotes.tcstowing.co.za` on your phone. Press **Sign in with Google** with janes.vanwyk@gmail.com.
2. Open **More - Settings** (or **Settings** on a PC) and fill in: company details, prices, base address, VAT, terms, banking details. Add a logo if you have one. **Save settings.**
   The app ships with **no prices**. It will show "Finish setup" until call-out fee, rate per km, phone and base address are filled in.
3. **Users**: add the Google email address of each staff member (role *Staff*). Staff can quote but cannot open Settings, Users or Backup.
4. On the phone: Chrome menu - **Add to Home screen / Install app** (iPhone: Safari Share - **Add to Home Screen**).

## Step 6 - First-run checklist (do this before the first real quote)
These are the four things that could not be tested in advance. Tick each one.

- [ ] **Sign-in works** on the phone and on the PC.
- [ ] **Create a test quote**: R-total is what you expect from your prices (check by hand).
- [ ] **Calculate distance** gives a believable km for two real addresses in your area (compare with Google Maps - there is a *Check in Google Maps* button). If the free map service cannot find an address, type the km by hand.
- [ ] **WhatsApp**: tap *WhatsApp* on the finalised quote - the message opens with the customer's number and the link. Send it to your own phone.
- [ ] **Open the link on a different phone** (not signed in). The quote shows without banking details. Tap **Accept** - the quote shows *Accepted* in the app.
- [ ] **Share PDF** works on your phone (it opens the share sheet). If your phone only downloads the PDF, attach it manually in WhatsApp/email - that is normal on some phones.
- [ ] **Print / Save as PDF** from the PC gives a clean one-page quote.
- [ ] **Offline**: put the phone in flight mode, create a draft, press *Save draft* - you see "Saved on this phone". Switch signal back on - it uploads and appears under Drafts.
- [ ] **Backup**: Backup & export - download the full backup and the quotes CSV.

### Clearing the test data before going live (optional)
Test quotes use up quote numbers. To start again at TCS-Q-2026-0001, open the Neon SQL editor for the project and run (this deletes ALL quotes, customers and history - only do it before real use):

```sql
delete from tcsq_quotes; delete from tcsq_customers; delete from tcsq_counters; delete from tcsq_audit;
```

## Updating later
- Changed API code: run `RUN_DEPLOY.bat` again (it is safe to repeat; tables are not wiped).
- Changed web files: upload the new files to the GitHub repository. Phones pick up the new version on the next open (they may need one refresh).

## Troubleshooting

| What you see | Likely cause | Fix |
|---|---|---|
| Login page says *not connected to the server* | `web\config.js` has an empty `apiBase` | Run `RUN_DEPLOY.bat`, upload the updated `config.js` |
| Google button missing / `origin_mismatch` | Step 2 not done or still propagating | Add the web address to the OAuth client, wait 5-10 minutes |
| *This Google account is not authorised* | Email not in Users | Owner adds it under Users (must be the exact Google email) |
| Browser console shows a CORS error | Web address differs from the one given to the deploy script | Run `RUN_DEPLOY.bat` again with the exact address |
| *The map service is not available* | Free OpenStreetMap/OSRM service busy or blocked | Type the km by hand; try again later |
| Address *not found* | Free map data is thin for some farm/street addresses | Use the nearest town or type km by hand |
| Customer link says *expired* | Link is valid until 30 days after the quote's valid-until date | Open the quote - *Reset customer link*, or Revise it |
| Phone still shows the old app | Old version cached | Close and reopen the app; on iPhone remove and re-add if needed |

## Security notes
- Staff access is by Google sign-in plus the Users list. Disabling a user cuts their sessions immediately. Sessions last 7 days.
- The customer link contains a long random code; it shows only that one quote and never the banking details. *Reset customer link* kills the old one.
- Issued quotes cannot be edited or deleted - only cancelled or revised - so your records stay trustworthy.
- Download a **full backup** regularly and keep it outside the app (for example Google Drive). Neon also provides its own database protection; check your Neon plan for retention.
