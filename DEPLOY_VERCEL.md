# Deploying the SmartGenX backend to Vercel

This repo is already set up for Vercel. You deploy the **whole repo** — Vercel
builds the React frontend (`build/`) as static files and runs the Express
backend (`backend/server.js`) as a serverless function via `api/index.js`.

Files that make this work (already committed):
- `api/index.js` — serverless entry, exports the Express app
- `vercel.json` — routing + Vercel Cron for automations
- `.vercelignore` — keeps the huge `android/`, `desktop/`, `release/` folders out

---

## 1. One-time deploy

1. Push this repo to GitHub.
2. In Vercel → **New Project** → import the repo.
3. Framework preset: **Other** (leave build settings as-is — `vercel.json` handles them).
4. Add the Environment Variables below (Settings → Environment Variables).
5. Click **Deploy**. You get a URL like `https://smartgenx.vercel.app`.

Then point the apps at it:
- **Teacher APK**: enter that URL in the app's "Enter manually" server field.
- **Admin EXE**: File → Change Server… → enter that URL (makes it a thin client).

---

## 2. Environment Variables (this is "where you replace the values")

Set these in **Vercel → Settings → Environment Variables**. This is the ONLY
place production secrets live — never in code. To change any value later, edit
it here and redeploy. Nothing in the source needs editing.

### Required
| Variable | Value | Notes |
|----------|-------|-------|
| `DATABASE_URL` | `postgresql://postgres:…@db.iwdsxrygkfegnyxakpub.supabase.co:5432/postgres` | Supabase → Settings → Database → Connection string (Direct, port 5432) |
| `DB_SSL` | `true` | Supabase requires SSL |
| `JWT_SECRET` | a long random string (32+ chars) | Generate a new one for production, keep it secret |
| `NODE_ENV` | `production` | |
| `CRON_SECRET` | a random string | Vercel Cron sends this so only Vercel can trigger automations |

### Turn OFF test mode for production
| Variable | Value | Notes |
|----------|-------|-------|
| `TEST_MODE` | `false` | So new schools are NOT auto-activated — they need a license key |

### WhatsApp — Meta Cloud API (optional, or set these per-school in the app UI)
These can be entered per-school in **Settings → WhatsApp Configuration** (stored
in the database), OR as global fallbacks here:
| Variable | Value |
|----------|-------|
| `TWILIO_SID` / `TWILIO_TOKEN` / `TWILIO_WHATSAPP` | only if you use Twilio instead of Meta |

> Meta credentials (Phone Number ID, Access Token, template) are entered per
> school in the app's Settings page — no env var needed.

### Payments (only if you enable Stripe online payments)
| Variable | Value |
|----------|-------|
| `STRIPE_SECRET_KEY` | from Stripe dashboard |
| `STRIPE_WEBHOOK_SECRET` | from the Stripe webhook you create (see §4) |

---

## 3. Automations on Vercel (how they run)

Serverless has no always-on process, so `vercel.json` registers a **Vercel Cron**
that calls `/api/cron/run` every 15 minutes. That endpoint fires any school
automation whose scheduled time has passed today (fee reminders, absence alerts,
exam/holiday notices). The once-per-day guard prevents double sends.

> ⚠️ **Vercel plan note:** frequent cron (every 15 min) needs the **Pro** plan.
> On the free/Hobby plan, Vercel Cron only runs **once per day**, so all
> automations would fire at a single daily time regardless of the times set in
> the app. For per-time-of-day automations, use Pro — or host on Railway/Render
> where the built-in minute scheduler works on any plan.

---

## 4. Webhooks — how to add and configure them

There are three webhook-style integrations. Here's how each is configured:

**a) Per-school automation webhook (n8n / Make / Zapier)** — already built.
The admin pastes their webhook URL in **Settings → Fee Receipt WhatsApp
Automation**. It's stored per-school in the DB (`schools.automation_webhook_url`).
When staff click "Send Receipt on WhatsApp", the receipt JSON is POSTed there.
To change it: edit the field in the app — no code, no redeploy.

**b) Stripe webhook (only if using online payments)**
1. In Stripe → Developers → Webhooks → Add endpoint.
2. Endpoint URL: `https://YOUR-VERCEL-URL/api/payments/webhook`
3. Copy the signing secret it gives you → set as `STRIPE_WEBHOOK_SECRET` in Vercel.

**c) Meta WhatsApp inbound webhook (only if you want to receive replies)**
Not required for sending. If you later want two-way messaging, add a verify
endpoint and set it in the Meta app dashboard — tell me and I'll add the route.

---

## 5. Known limitation on Vercel: file uploads

Vercel's filesystem is read-only except `/tmp`, which is wiped between
invocations. Uploads (student photos, logos, documents) currently write to
`/tmp` so they **don't crash**, but they **won't persist**. For durable uploads
on Vercel you must switch storage to **Supabase Storage** (a bucket + signed
URLs). This is a follow-up change — ask and I'll wire it in. If you host on
Railway/Render instead, disk uploads persist and no change is needed.
