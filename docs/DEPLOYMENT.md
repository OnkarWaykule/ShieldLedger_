# ShieldLedger — Deployment Guide (Supabase + Render + Vercel)

No Docker is required to deploy ShieldLedger using this stack.

---

## 1. Supabase (PostgreSQL Database)

1. Create a new project in [Supabase](https://supabase.com/).
2. Go to **Project Settings → Database → Connection string (URI)** (use the **Session pooler** URI if deploying on IPv4-only environments like Render free tier).
3. Convert the scheme from `postgresql://` to `postgresql+psycopg://` so SQLAlchemy + psycopg3 use it:
   ```text
   postgresql+psycopg://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```
4. *(Optional — only if migrating existing local SQLite data)*:
   ```powershell
   backend\.venv\Scripts\python.exe backend\scripts\migrate_sqlite_to_pg.py `
     --source finance_tracker.db `
     --target-url "postgresql+psycopg://..."
   ```

---

## 2. Render (FastAPI Backend + ML Pipeline)

1. Push your repository to GitHub/GitLab.
2. In [Render](https://render.com/), choose **New → Blueprint** (uses `render.yaml`) or create a **Web Service** with:
   - **Root Directory:** `backend`
   - **Runtime:** Python `3.12.3`
   - **Build Command:** `pip install .`
   - **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/v1/health`
3. Set the environment variables:
   - `APP_ENV`: `production`
   - `DATABASE_URL`: your `postgresql+psycopg://...` Supabase URI
   - `JWT_SECRET_KEY`: a strong random 32+ byte secret
   - `CORS_ORIGINS`: `["https://your-app.vercel.app"]`
4. Deploy and verify `https://<your-render-service>.onrender.com/api/v1/health/ready` returns `{"status":"ready","database":"ok"}`.

---

## 3. Vercel (React + Vite Frontend)

1. Open [frontend/vercel.json](../frontend/vercel.json) and replace `https://YOUR-RENDER-SERVICE.onrender.com` with your actual Render service URL.
   - This proxies `/api/*` through Vercel so `HttpOnly` refresh cookies remain same-origin.
2. In [Vercel](https://vercel.com/), import your repository and set:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Deploy and visit your Vercel URL!
