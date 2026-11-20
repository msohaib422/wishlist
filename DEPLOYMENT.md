# Deployment Guide — Wishlist (Single Vercel Project)

## 1. Project architecture overview

Wishlist is an npm-workspaces monorepo deployed as **one Vercel project** from **one GitHub repository**.

```
wishlist/
├── api/
│   └── index.js                 # Vercel serverless entry (exports Express app)
├── backend/
│   └── src/...                  # Express API, Mongoose models, services
├── frontend/
│   └── src/...                  # Vite + React SPA
├── vercel.json                  # Build, routing, cron, headers
└── package.json                 # Workspaces root
```

- Frontend build output: `frontend/dist`
- Backend runs as a single serverless function at `/api/*` via `api/index.js`
- MongoDB Atlas is the production database
- Cloudinary stores uploads (memory storage only, no local filesystem)
- Vercel Cron triggers `/api/cron/lifecycle` every 10 minutes

## 2. Prerequisites

- Node.js >= 18.17 (Node 20 recommended)
- A GitHub account and repository
- A Vercel account
- A MongoDB Atlas cluster (free tier is fine)
- (Optional) A Cloudinary account for uploads
- (Optional) An SMTP provider for transactional email

## 3. Required accounts and services

| Service | Required | Purpose |
|---------|----------|---------|
| GitHub | Yes | Source repository |
| Vercel | Yes | Hosting, serverless functions, cron |
| MongoDB Atlas | Yes | Database |
| Cloudinary | No | Image/document uploads (returns 503 if unset) |
| SMTP provider | No | Password reset and notification emails |

## 4. GitHub repository preparation

From the repository root:

```bash
git status
git add .
git commit -m "Prepare Wishlist for Vercel deployment"
```

Ensure `.env` is **not** committed (it is gitignored). Only `.env.example` should be committed.

## 5. Push the project to GitHub

```bash
git remote add origin https://github.com/<your-username>/<your-repo>.git
git branch -M main
git push -u origin main
```

## 6. Create ONE Vercel project

1. Go to https://vercel.com/new
2. Import the GitHub repository created above.
3. Do **not** create separate projects for frontend/backend.

## 7. Import the existing GitHub repository

Select the repository and click **Import**.

## 8. Correct Vercel Root Directory setting

Set **Root Directory** to the repository root (leave blank / `.`). Do not set it to `frontend` or `backend`.

## 9. Build and deployment configuration

Vercel should detect these from `vercel.json` and the root `package.json`:

- Framework Preset: Vite (or Other)
- Install Command: `npm install`
- Build Command: `npm run build`
- Output Directory: `frontend/dist`
- Node.js Version: 20.x

`vercel.json` (already in repo):

```json
{
  "version": 2,
  "buildCommand": "npm run build",
  "installCommand": "npm install",
  "outputDirectory": "frontend/dist",
  "functions": {
    "api/index.js": { "maxDuration": 30 }
  },
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index" },
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "crons": [
    { "path": "/api/cron/lifecycle", "schedule": "*/10 * * * *" }
  ]
}
```

## 10. Complete list of environment variables

Set these in the Vercel project (Settings → Environment Variables), for Production (and Preview if desired).

### Required

| Variable | Example / Notes |
|----------|-----------------|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas SRV connection string |
| `JWT_SECRET` | Long random secret (32+ chars) |
| `CLIENT_URL` | Your production domain, e.g. `https://your-app.vercel.app` |

### Optional / feature-specific

| Variable | Default | Notes |
|----------|---------|-------|
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `COOKIE_SAME_SITE` | `lax` | Use `none` only for split-domain deployments |
| `CLOUDINARY_CLOUD_NAME` | — | Required for uploads |
| `CLOUDINARY_API_KEY` | — | Required for uploads |
| `CLOUDINARY_API_SECRET` | — | Required for uploads |
| `CLOUDINARY_FOLDER` | `wishlist` | Upload folder prefix |
| `MAX_FILE_SIZE_MB` | `5` | Upload size limit |
| `EMAIL_ENABLED` | `false` | Set `true` to send email |
| `SMTP_HOST` | — | SMTP server |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_USER` | — | SMTP username |
| `SMTP_PASS` | — | SMTP password |
| `EMAIL_FROM` | `Wishlist <no-reply@wishlist.in>` | Sender address |
| `CRON_SECRET` | — | Required for cron endpoint security |
| `ADMIN_EMAIL` | `admin@wishlist.in` | Used by seed script |
| `ADMIN_PASSWORD` | `Admin@1234` | Used by seed script |
| `PORT` | `5000` | Not used on Vercel |

### Frontend

| Variable | Value |
|----------|-------|
| `VITE_API_URL` | `/api` |

## 11. How to configure environment variables in Vercel

Vercel Dashboard → Project → Settings → Environment Variables. Add each variable for Production (and Preview if you want preview deployments to work). Redeploy after adding or changing variables.

## 12. Database production configuration

1. Create a MongoDB Atlas cluster.
2. Create a database user with read/write access.
3. Network Access: allow `0.0.0.0/0` (Vercel IPs are dynamic) or use Vercel's static IPs if on a paid plan.
4. Copy the SRV connection string and set it as `MONGODB_URI`, including database name, e.g.:
   `mongodb+srv://user:pass@cluster.mongodb.net/wishlist?retryWrites=true&w=majority`
5. The app caches the Mongoose connection on `global` for warm serverless reuse and retries on failure.
6. Indexes are created automatically by Mongoose on first connection.

## 13. File storage configuration

Uploads use `multer` memory storage and are sent to Cloudinary. No local filesystem is used, which is required for Vercel. Set `CLOUDINARY_*` variables to enable uploads; otherwise upload endpoints return `503`.

## 14. How to deploy

After pushing to GitHub and configuring environment variables, Vercel deploys automatically on every push to `main`. To deploy manually:

```bash
git push origin main
```

Or use the Vercel dashboard → Deployments → Redeploy.

## 15. How to verify frontend and backend

1. Open `https://your-app.vercel.app` — the SPA should load.
2. Refresh a nested route (e.g. `/app/groups`) — should not 404 (SPA fallback).
3. Check `https://your-app.vercel.app/api/health` — should return `{ success: true, data: { status: "ok" } }`.
4. Register/login and verify cookies are set (same origin).
5. Test CRUD flows and uploads.
6. Verify Vercel Cron runs (Dashboard → Cron Jobs) and `/api/cron/lifecycle` returns 200 with `Authorization: Bearer <CRON_SECRET>`.

## 16. Troubleshooting common deployment errors

- **500 on all API routes / "MONGODB_URI must be set"**: set `MONGODB_URI` in Vercel env vars.
- **401/403 from cron**: ensure `CRON_SECRET` is set and the endpoint receives `Authorization: Bearer <secret>`.
- **CORS errors**: set `CLIENT_URL` to your production domain.
- **Uploads return 503**: set `CLOUDINARY_*` variables.
- **Email not sent**: set `EMAIL_ENABLED=true` and SMTP variables.
- **Nested route 404 on refresh**: verify `vercel.json` SPA rewrite is present.
- **Function timeout**: optimize queries or increase `maxDuration` in `vercel.json` (max 60s on Pro, 10s/60s depending on plan).
- **Cold start DB errors**: Atlas network access must allow Vercel (0.0.0.0/0).

## 17. Redeploy after future GitHub commits

Every push to `main` triggers an automatic production redeployment. Pull requests create preview deployments.

## 18. Production security checklist

- [ ] `JWT_SECRET` is a long random value, not the dev default
- [ ] `MONGODB_URI` uses a dedicated production user
- [ ] Atlas network access is configured (0.0.0.0/0 or Vercel IPs)
- [ ] No secrets committed in `.env`
- [ ] `CLIENT_URL` matches the production domain
- [ ] `CRON_SECRET` is set
- [ ] Cloudinary credentials are set if uploads are used
- [ ] SMTP credentials are set if email is used
- [ ] Admin seed password changed from default
- [ ] HTTPS enforced by Vercel (automatic)
