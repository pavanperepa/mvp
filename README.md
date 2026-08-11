# Scout lead discovery MVP

Scout converts any public company website into an editable profile, then discovers evidence-backed leads and collaborators from keyless public data sources. No API keys, no model provider.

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

No model or search API key is required. Collaborators come from OpenStreetMap (via Nominatim + Overpass); leads come from the Grants.gov API.

## Deploy to Render

Create a Render Blueprint from `render.yaml`. It provisions the API, frontend, and Postgres database — **no secrets to configure**. If Render assigns different service hostnames, update `CORS_ORIGINS` and `VITE_API_URL` to the assigned URLs.

## Known limits

- **Lead relevance is rough.** Grants.gov keyword matching is weak, so leads are real and contactable but often off-topic. `DiscoveryProvider` in `backend/app/services/search_service.py` is the seam for swapping in a better source (SAM.gov is the closest fit for AEC work).
- **Collaborator coverage tracks OpenStreetMap density.** Major metros return strong results; sparser areas return fewer, and occasionally a non-firm that happens to carry an `office` tag.

## Verify

```powershell
cd backend
uv run pytest

cd ..\frontend
npm run build
npm audit --audit-level=moderate
```
