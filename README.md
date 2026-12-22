# Manuel Graphics

The existing static website is served from the repository root (`index.html`). Vercel's **Root Directory** should remain the repository root; no `code/` directory or build command is needed. The `api/` directory contains Vercel Node.js functions for orders, secure uploads, and the private admin dashboard.

## Backend setup

The site remains usable as a static page before the backend is configured. Until setup is complete, order submissions open WhatsApp but are explicitly **not saved**; receipt uploads and admin features stay unavailable.

1. Create a Supabase project on a plan you approve.
2. For a new project, run [`supabase/schema.sql`](supabase/schema.sql). For an existing project, run [`supabase/migrations/20261222000000_multi_service_orders.sql`](supabase/migrations/20261222000000_multi_service_orders.sql) to add an order-items snapshot and backfill every existing order from its original service and price. The migration does not remove or rewrite existing order information.
3. In Supabase Authentication, create the administrator account manually and disable public sign-ups. Do not put an admin password in website code.
4. Add these environment variables to the Vercel project (Production, and Preview if required):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never use a `NEXT_PUBLIC_` prefix or publish this value.
   - `ADMIN_EMAIL` — the email address of the administrator account.
5. Redeploy from Vercel after setting the variables.
6. Open `/admin.html`, sign in, and upload the exact official logo file plus the completed project images. The prepared Eco Card Advert, BelleFood Advert, and Paulo Tutorial Advert buttons group each original upload under its matching portfolio storage path; they do not publish placeholders or sample artwork. Portfolio images and the logo are public; order references and receipts are stored privately.

The order API derives every selected service price from [`lib/catalog.json`](lib/catalog.json), saves the itemized services and combined total on one order, and accepts one private receipt for that complete order. Payment approval is always manual: a receipt changes an order to `Receipt Submitted`; only an administrator who has checked PalmPay should change it to `Payment Approved`.

Run the focused backend tests with `node --test tests/*.test.js`.

## Contact and payment details

WhatsApp is the primary contact channel. Website orders are saved first when the backend is connected, then a WhatsApp message is prepared for the customer to send. Admin approval messages are prepared as WhatsApp links and require a human to send them; no WhatsApp Business API is connected.

PalmPay account details are displayed on the public order page. The account holder/guardian approved publication for this version.

## Deployment

Connect the repository to Vercel with the repository root as the **Root Directory**. Vercel serves `index.html` directly and discovers functions under `api/`; no build step or npm dependencies are required. The GitHub-to-Vercel integration must be connected and enabled for pushes to deploy automatically.
