# Scout lead discovery MVP

Scout converts any public company website into an editable profile and discovers evidence-backed leads and collaborators using configured model and web-search providers.

## Start locally

In one terminal:

```powershell
cd backend
uv sync --dev
uv run uvicorn app.main:app --reload
```

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to FastAPI at `http://localhost:8000`.

No model or search API key is required.

## Deploy to Render

Create a Render Blueprint from `render.yaml`. It provisions the API, frontend, and Postgres database. If Render assigns different service hostnames, update `CORS_ORIGINS` and `VITE_API_URL` to the assigned URLs.

## Verify

```powershell
cd backend
uv run pytest

cd ..\frontend
npm run build
npm audit --audit-level=moderate
```
