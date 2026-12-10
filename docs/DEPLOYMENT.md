# Deployment Guide — Karnataka Local Event Crowd Level Predictor

This guide explains how to deploy the **Karnataka Local Event Crowd Level Predictor** online using free/hobby cloud platforms:
- **Frontend (Static SPA)**: Vercel or Netlify
- **Backend (FastAPI + Scikit-learn)**: Render or Railway
- **Database (Managed PostgreSQL)**: Render Postgres, Neon, or Supabase

> **Status Note**: No live cloud URL is pre-deployed by this repository. Follow the steps below to deploy your own instance.

---

## 1. Pre-Deployment Checklist

1. Ensure the repository is pushed to GitHub/GitLab.
2. Verify all tests and builds pass locally:
   ```bash
   cd backend && source .venv/bin/activate && pytest -v
   cd ../frontend && npm run build
   ```
3. Review the provided deployment files:
   - `backend/Dockerfile` (Python 3.13 slim production container running `uvicorn` on `$PORT`)
   - `backend/Procfile` (`web: uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`)
   - `backend/render.yaml` (Render Blueprint for FastAPI + `karnataka-crowd-db`)
   - `frontend/vercel.json` (SPA fallback rewrite `"/(.*)" -> "/index.html"`)
   - `frontend/.env.example` (`VITE_API_URL=http://localhost:8000`)

---

## 2. Step 1 — Provision Managed PostgreSQL

SQLite (`karnataka_crowd.db`) must **not** be used in cloud PaaS deployments because container filesystems are ephemeral. Provision a managed PostgreSQL database first:

- **Option A — Render Postgres**: Created automatically if you deploy via `render.yaml`, or create a new PostgreSQL instance in the Render Dashboard (`karnataka-crowd-db`).
- **Option B — Neon or Supabase**: Create a free PostgreSQL project and copy the **PostgreSQL connection string** (`postgresql://user:password@host:5432/dbname?sslmode=require`).

> **Note**: `backend/app/config.py` (`Settings.normalized_database_url`) automatically converts legacy `postgres://` URIs to `postgresql://` for SQLAlchemy 2.0 compatibility.

---

## 3. Step 2 — Deploy the FastAPI Backend (Render or Railway)

### Option A: Render Blueprint (`backend/render.yaml`)
Render looks for `render.yaml` at the **repository root** by default. To use the provided `backend/render.yaml` as a Blueprint:
1. Copy `backend/render.yaml` to `./render.yaml` at the repository root (note that `rootDir: backend` is already configured inside it).
2. In the Render Dashboard, click **New + -> Blueprint** and select your repository.
3. Render provisions:
   - Web Service `karnataka-crowd-api` (`runtime: python`, `PYTHON_VERSION: 3.13.15`, `healthCheckPath: /api/health`)
   - PostgreSQL database `karnataka-crowd-db` wired via `DATABASE_URL`
4. Set `CORS_ORIGINS` once your frontend URL is known (see Step 4).

### Option B: Render Web Service / Railway (Manual or Docker)
If deploying manually on Render or Railway:
- **Root Directory**: `backend`
- **Build Method**:
  - Native Python: `pip install -r requirements.txt`
  - Or Docker: automatically uses `backend/Dockerfile`
- **Start Command** (native Python / `Procfile`):
  ```bash
  alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT
  ```
- **Health Check Path**: `/api/health`
- **Environment Variables**:
  | Variable | Value | Purpose |
  |---|---|---|
  | `APP_ENV` | `production` | Enables production runtime behavior |
  | `DATABASE_URL` | `postgresql://...` | Managed PostgreSQL URI |
  | `CORS_ORIGINS` | `https://your-frontend.vercel.app` | Comma-separated allowed frontend origins |
  | `ML_ARTIFACTS_DIR` | `ml_artifacts` | Directory for trained `.joblib` artifacts |
  | `AUTO_SEED` | `true` | Seeds 31 Karnataka districts, venues, thresholds, and demo dataset if DB is empty |

### Running Alembic Migrations Manually (If Needed)
If your platform does not run `alembic upgrade head` in the start command, run it once against the production `DATABASE_URL`:
```bash
cd backend
DATABASE_URL="postgresql://..." alembic upgrade head
```

---

## 4. Step 3 — Deploy the React Frontend (Vercel or Netlify)

### Vercel
1. Import the GitHub repository in Vercel.
2. Set **Root Directory** to `frontend`.
3. Confirm build settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-backend-service-domain>` (no trailing slash, matching `frontend/src/api/client.js`).
5. Deploy. `frontend/vercel.json` ensures deep links like `/events/1`, `/predict`, and `/map` rewrite cleanly to `/index.html`.

### Netlify
1. Set **Base directory** to `frontend`, **Build command** to `npm run build`, and **Publish directory** to `frontend/dist`.
2. Add a `frontend/public/_redirects` file with:
   ```text
   /*    /index.html   200
   ```
3. Set `VITE_API_URL` in Netlify site environment variables and deploy.

---

## 5. Step 4 — Configure CORS & Verify Health Checks

1. Copy your deployed frontend URL (e.g., `https://your-project.vercel.app` or `https://your-project.netlify.app`).
2. Update `CORS_ORIGINS` on your backend service (Render/Railway) to match that exact origin (no trailing slash). If supporting multiple origins, separate with commas:
   ```text
   https://your-project.vercel.app,http://localhost:5173
   ```
3. Restart/redeploy the backend service so `Settings` reloads `CORS_ORIGINS`.
4. Verify backend readiness:
   - `GET https://<your-backend>/api/health` -> should return healthy status, DB status, and ML readiness.
   - `GET https://<your-backend>/api/ml/status` -> should confirm trained Scikit-learn metrics.
5. Open your deployed frontend URL and verify:
   - `/` loads KPIs and recent predictions without browser console CORS errors.
   - `/map` loads OpenStreetMap tiles and all 31 Karnataka districts.
   - `/predict` returns live predictions from `POST /api/predictions/predict`.

---

## 6. Free Hosting Limitations (Important Real-World Constraints)

When running on **$0 / free cloud tiers**, be aware of the following infrastructure constraints:

1. **Cold-Start Sleeping Services (~15 Minutes Inactivity)**
   - Free web service tiers (such as Render Free) automatically spin down containers after **15 minutes of inactivity**.
   - The first request after sleep incurs a **30–60+ second cold start** while the container boots, runs migrations/startup checks, and loads `scikit-learn` / `joblib` artifacts into memory. The frontend may initially show loading skeletons or a timeout until the backend wakes up.

2. **512 MB RAM Limit (ML Ensemble & Worker Ceiling)**
   - Free containers are typically capped at **512 MB RAM** (e.g., Render Free Web Service).
   - Keep `uvicorn` at a **single worker** (do not pass `--workers 2` or higher on 512 MB RAM, as each worker duplicates Python + Pandas + Scikit-learn memory).
   - Very large `RandomForestRegressor` ensembles (`n_estimators` too high or deep trees on thousands of one-hot encoded columns) or massive CSV imports can trigger Out-Of-Memory (`OOMKilled` / exit code 137) restarts.

3. **Ephemeral Local Filesystem**
   - Free PaaS containers wipe their local disk on every redeploy, restart, or sleep cycle.
   - **Database**: Never rely on local SQLite (`karnataka_crowd.db`) in production—all data would vanish on restart. Always use a managed PostgreSQL `DATABASE_URL`.
   - **ML Artifacts**: Locally saved `ml_artifacts/` `.joblib` files are lost when the container recycles; the backend must re-load or retrain artifacts from PostgreSQL on startup if the directory is empty.

4. **Free Database Storage, Row, Connection & Expiry Limits**
   - **Render Free PostgreSQL**: Subject to strict storage caps (e.g., 1 GB), no automated backups, and free databases expire after their trial/free window (historically 90 days on Render's free Postgres tier) unless upgraded or migrated.
   - **Neon / Supabase Free Tiers**: Enforce storage caps (~500 MB), limited concurrent connections, and project pausing/compute-hour quotas when idle.
   - Periodically export your dataset via `GET /api/dataset/export-csv` (or the **Dataset Management** page) so manual observations and historical records are safely backed up outside the free database.
