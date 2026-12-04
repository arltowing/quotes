# TCS Quote - User Manual (Version 1.0)

## Install on your phone
- **Android (Chrome):** open the web address - menu (three dots) - **Add to Home screen** / **Install app**.
- **iPhone (Safari):** open the web address - Share - **Add to Home Screen**.
Sign in with your Google account. Only people the owner added under *Users* can sign in.

## Make a quote
Tap the red **+ New quote**.

**On a PC (wide screen):** everything is on one page - Customer, Vehicle, Route and Pricing - and the finished quotation is shown on the right and updates while you type. The numbered tabs (1-3) jump to a section; **Review & send** goes to step 4. **Print** and **PDF preview** on the right work before you save.

**On a phone:** the same, in 4 steps:
1. **Customer & vehicle** - Search an existing customer by name or number, or type a new one. Name and cellphone (or email) are needed. Pick the vehicle condition; *Non-running* and *Winch required* fill in the loading and winch fees from Settings.
2. **Route** - **Easiest:** on the map, the button *A Pickup* is selected - click (or tap) the pickup place; it switches to *B Destination* - click the destination. The addresses fill in and the distance is worked out by itself. Or type an address and press **Find** (or Enter) and choose the right one from the list. **Use my location** puts A (or B) where your phone is. Drag the map to move it; + / - or double-click to zoom. Typing a new address removes that pin - press Find again.
   Older way, still works: Type the pickup and destination. Tap **Calculate distance** for a map estimate (the route is drawn on a map with pins A and B), then check the "found as" addresses match what the customer said. You can type the km yourself at any time. Tick or untick *base to pickup* and *return to base* to decide what you charge for. **Check in Google Maps** opens the route.
3. **Pricing** - Everything starts from your Settings and can be changed per quote: call-out, rate per km, loading, winch, tolls, waiting time, night/weekend/holiday surcharge, extra charges, discount, VAT. The total at the bottom updates as you type. A minimum charge tops the price up if the job comes out lower.
4. **Preview & send** - Check the quote. Press **Finalise & share**.

**Save draft** keeps it unsent. Drafts can be edited and deleted (the owner can restore deleted drafts).

## Send it
After *Finalise & share* the quote is locked and has its number (for example TCS-Q-2026-0001) and a "valid until" date.
- **WhatsApp** - opens WhatsApp with the customer's number, a short message, and the link.
- **Email** - opens your email app with the same message.
- **Share PDF** - shares the PDF file itself (on phones that allow it; otherwise it downloads and you attach it).
- **Download PDF / Print** - for the PC or the printer.
- **Copy link** - paste it anywhere.

The customer opens the link without signing in. They can view, download the PDF, and **accept or decline** by typing their name. The banking details are never shown on the link; they appear on the PDF only if you tick that in Settings.

## Quote status
| Status | Meaning |
|---|---|
| Draft | Not sent yet - can be edited |
| Sent | Sent to the customer, waiting |
| Accepted / Declined | The customer used the link, or you marked it (the app records who and when) |
| Expired | Past its valid-until date (automatic) - customers cannot accept it online |
| Cancelled | You cancelled it |
| Superseded | A newer revision was sent |

**Changing a sent quote:** open it and press **Revise**. This creates the same quote number with `-R2`; when you send the revision the old one becomes *Superseded*. Sent quotes are never edited in place - that keeps your records clean for tax time.

## Working without signal
You can build a quote and press **Save draft** with no signal: it is kept on the phone ("Pending sync") and uploads by itself when signal returns. You cannot *Finalise & share* offline, because the quote number and link come from the server. The app also opens offline and shows the last information it saved.

## Customers
Customers are saved automatically from quotes (matched by cellphone number). **Customers** shows the list; tap **Quote** to start a new quote for them, **History** to see their quotes, **Edit** to correct details. Editing a customer does not change old quotes.

## Owner only
- **Settings** - company details and logo, default prices, base address, VAT, quote prefix/validity/terms/footer, banking details, towing vehicles.
- **Users** - add staff by Google email; make someone owner; disable a person.
- **Backup & export** - full backup (JSON), quotes (CSV for Excel), customers (CSV). Do this regularly and give the CSV to your accountant at year end.

## Good to know for tax records
A quote is **not** proof of income. Version 1.0 holds quotes. Jobs, invoices, payments and expenses are the next stage.


## Customer-facing quote details (REV5)
In Settings, choose a default: **Simple** (recommended), Detailed, or Custom. In New quote > Charges and Review & send, you can change the choice for an individual quote.
- **Simple**: one Vehicle Recovery & Transport Service line; VAT and total still shown. No kilometres or R/km.
- **Detailed**: all cost lines, kilometres and rates.
- **Custom**: tick which charges appear; the rest is combined into Other transport services / adjustments. The total is never recalculated by this choice.
Banking details have their own area in Settings, including Payment reference. Tick Print banking details on the PDF to include them on staff PDFs. The public customer link never exposes bank details.
