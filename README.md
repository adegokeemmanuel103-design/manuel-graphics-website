# Manuel Graphics

The existing static website is served from the repository root (`index.html`). Vercel's **Root Directory** should remain the repository root; no `code/` directory or build command is needed. The `api/` directory contains Vercel Node.js functions for orders, secure uploads, and the private admin dashboard.

## Backend setup

The site remains usable as a static page before the backend is configured. Until setup is complete, order submissions open WhatsApp but are explicitly **not saved**; receipt uploads and admin features stay unavailable.

1. Create a Supabase project on a plan you approve.
2. In its SQL editor, run [`supabase/schema.sql`](supabase/schema.sql). This creates the tables and the private `receipts` and `references` buckets plus the public `portfolio` bucket.
3. In Supabase Authentication, create the administrator account manually and disable public sign-ups. Do not put an admin password in website code.
4. Add these environment variables to the Vercel project (Production, and Preview if required):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never use a `NEXT_PUBLIC_` prefix or publish this value.
   - `ADMIN_EMAIL` — the email address of the administrator account.
5. Redeploy from Vercel after setting the variables.
6. Open `/admin.html`, sign in, and upload the official logo and the completed portfolio images. Portfolio images and the logo are public; order references and receipts are stored privately.

The order API derives service prices from [`lib/catalog.json`](lib/catalog.json). Payment approval is always manual: a receipt changes an order to `Receipt Submitted`; only an administrator who has checked PalmPay should change it to `Payment Approved`.

Run the focused backend tests with `node --test tests/*.test.js`.

## Contact and payment details

WhatsApp is the primary contact channel. Website orders are saved first when the backend is connected, then a WhatsApp message is prepared for the customer to send. Admin approval messages are prepared as WhatsApp links and require a human to send them; no WhatsApp Business API is connected.

PalmPay account details are displayed on the public order page. The account holder/guardian approved publication for this version.

## Deployment

Connect the repository to Vercel with the repository root as the **Root Directory**. Vercel serves `index.html` directly and discovers functions under `api/`; no build step or npm dependencies are required. The GitHub-to-Vercel integration must be connected and enabled for pushes to deploy automatically.
