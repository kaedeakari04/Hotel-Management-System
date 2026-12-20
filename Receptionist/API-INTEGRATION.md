# Oakhaven API integration

The browser-facing receptionist workflows are wired to the Express API when `HMS_API_ENABLED` is `true` in `hms-config.js`. Keep it `false` for the existing local demo. Serve the site over HTTP(S), not `file://`.

## Setup

1. Create a Supabase project and apply `supabase/migrations/202612190001_initial_hms.sql`.
2. Create an Auth user for each receptionist, then provision the matching `staff_profiles` row from a trusted Supabase admin context. Never let a user assign their own role. Start with `receptionist`; add `admin` only when that workflow is approved.
3. Copy `api/.env.example` to `api/.env`, fill in the Supabase URL, anon key, service-role key and PayMongo test/webhook values locally. Do not put secret keys in browser code or commit `.env`.
4. From `api/`, run `npm install` and `npm start`. The API listens on port 3000 by default. Configure `APP_ORIGIN` to the exact origin serving the browser app.
5. Set `HMS_API_ENABLED = true` in `Receptionist/hms-config.js` and set `HMS_API_BASE_URL` to the API's `/api/v1` URL when it is not on the default host/port.
6. Import `api/postman/Oakhaven-HMS.postman_collection.json` into Postman. Set local credentials and access token there; do not save production secrets in the collection.

The migration creates the private `guest-documents` storage bucket and starter room/service/reference data. Philippine province and city/municipality choices in Register New Guest come from `Receptionist/philippine-locations.js`, generated from the supplied PSA PSGC 3Q 2026 workbook. PSGC does not include postal codes, so the ZIP/postal code is entered manually unless approved postal-code reference rows are configured. International region/city suggestions and optional postal-code choices depend on the reference rows loaded into Supabase; verify their source and completeness before using them for production records.

## Connected browser workflows

- Login uses Supabase Auth through the API; the active staff profile controls access.
- Register New Guest validates the profile and ID images, uploads documents to private storage, and creates the guest plus document references with an idempotent database operation.
- Reservation Dashboard, availability/search, reservation creation, amenities, payment, check-in, check-out, room transfer, service requests and service payment use the API instead of their demo `localStorage` handlers.
- Prices and payment balances are calculated by the server in PHP centavos. PayMongo checkout sessions are created server-side; only a verified provider webhook marks PayMongo payments paid.

## Deliberate limitations before production

- Stay extensions are disabled in API mode until the additional nights can be quoted, paid, and applied transactionally. The endpoint returns `501`; do not re-enable the old local/demo extension handler for live data.
- The existing late check-out policy is enforced as a server-side block after noon; after 6 PM or the scheduled checkout date, manager review is required. The API does not yet support collecting the late fee or manager override.
- The initial migration has not been applied to a live Supabase project here. Verify it in a disposable Supabase project, provision staff, seed full reference data, configure PayMongo test webhooks, and run the Postman collection before enabling API mode for staff.
- Guest-document access is private. Add an authenticated, audited document-view endpoint if staff need to retrieve images; do not expose a public bucket URL.

## API contract

All `/api/v1` routes except sign-in/refresh require a Supabase bearer token for an active `staff_profiles` account. Writes use server-side validation, database constraints/transactions, and idempotency keys where applicable. API dates are ISO `YYYY-MM-DD`; money is integer PHP centavos.

Main routes: `/auth/session`, `/auth/refresh`, `/reference/*`, `/guests`, `/rooms/availability`, `/reservations`, `/reservations/:id`, `/reservations/:id/services`, `/reservations/:id/payments/quote`, `/reservations/:id/payments/cash`, `/reservations/:id/payments/paymongo/checkout-sessions`, `/reservations/:id/check-in`, `/reservations/:id/check-out`, `/reservations/:id/transfer`, `/reservations/:id/extend`, `/services`, and `/dashboard/front-desk`. PayMongo webhooks use `/api/v1/webhooks/paymongo`; health is `/health`.

Use test credentials only while validating PayMongo. Never treat a return redirect as proof of payment, and never expose the Supabase service-role key or PayMongo secret/webhook key to the browser.
