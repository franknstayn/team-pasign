# Team PaSign

Small self-hosted app: upload a PDF, place signature/initials/date/text fields for each team member, send each person their own **shared signing link**. Signers can draw, type, **upload** their signature (white background removed automatically), or reuse a **saved signature**. When everyone has signed, the server stamps the PDF and appends an audit-trail page.

## Run locally
```bash
cp .env.example .env   # set NUXT_ADMIN_PASSWORD and NUXT_SESSION_SECRET
source ~/.nvm/nvm.sh && nvm use
pnpm install
pnpm dev
```
Open http://localhost:3000 and log in with the admin password.

## Run with Docker
```bash
docker compose up -d --build
```
Data (SQLite DB + PDFs) lives in the `pasign-data` volume. Set `NUXT_PUBLIC_PUBLIC_URL` to the address people will open, so links point there. Put it behind HTTPS for anything beyond a trusted LAN.

## Deploy on Netlify
On Netlify the app stores PDFs in **Netlify Blobs** and its data in **Netlify Database** (Postgres). Locally and in Docker it keeps using SQLite and the `data/` folder.

1. Push this folder to a Git repo and create a Netlify site from it (`netlify.toml` already sets the build).
2. Database: nothing to do. Because `@netlify/database` is a dependency, Netlify provisions the database on deploy and applies `netlify/database/migrations/` (sets `NETLIFY_DB_URL`). You can also create it first under Data & Storage → Database. Any other Postgres works through `DATABASE_URL` (tables are then created on first request).
3. In Site settings → Environment variables, set `NUXT_ADMIN_PASSWORD`, `NUXT_SESSION_SECRET` and `NUXT_PUBLIC_PUBLIC_URL` (your site URL, e.g. `https://your-site.netlify.app`).
4. Deploy. Blobs need no setup.

Schema changes: add a new migration file (`<number>_<slug>.sql`, sorting after the existing ones) and update `TABLES` in `server/utils/db.ts` to match. Never edit a migration that has already been applied.

Netlify limits: function requests are capped at about 6 MB, so PDF uploads are limited to 4 MB there (`NUXT_PUBLIC_MAX_UPLOAD_MB`). Very large PDFs may also hit the function time limit when the signed file is built.

## How it works
- **Admin** (password): upload, add signers, place fields, "Lock & get links", copy each link to its person, download the signed PDF. Lost a link? The link icon next to a signer issues a new one (the old one stops working).
- **Signer** (link only, no account): fills only their own fields. They can save a signature/initials for later documents, protected by a **PIN they choose** (6–12 digits). A saved signature can't be seen or used without that PIN; 5 wrong tries lock it for 30 minutes. "Forgot PIN" removes the saved signature so they can save a new one.
- **Server**: only receives the signature image + field id, checks the link owns the field, and composes the PDF itself with pdf-lib. Field positions are stored in PDF points, so rotated pages and crop boxes line up.
- **Output**: flattened PDF + audit page (signers, times, IPs, browsers, original SHA-256). The signed file's SHA-256 is shown on the document page.

## Security notes
- `NUXT_ADMIN_PASSWORD` must be at least 12 characters in production. Login locks an IP out for 15 minutes after 8 wrong passwords.
- On Netlify the client IP comes from Netlify's own header. In Docker behind your own reverse proxy, set `TRUST_PROXY=1` so the real client IP (from `X-Forwarded-For`) is used; without a proxy leave it unset.
- If a signed PDF can't be built (e.g. a timeout), the document page shows **Create signed PDF** to retry; the last signer's page offers the same.
- Date fields use the signer's own timezone.

## Limits
- Electronic signature with an audit trail, not a certificate-based (PKCS#7) digital signature.
- Whoever has a link can sign as that person — share links privately.
- No email sending yet; links are copied manually.
- Built-in PDF fonts are Latin-only: characters outside that set in text fields print as `?` (signatures are images, so they're unaffected).
