# Scout backend

Layered FastAPI application managed with `uv`. It extracts editable profiles and separately discovers collaborators and leads without company-specific vocabularies.

```powershell
uv sync --dev
uv run uvicorn app.main:app --reload
```

No model or search API key is required. Profile extraction runs locally and discovery uses the public Google News RSS feed.

Run the focused test suite with:

```powershell
uv run pytest
```

## API resources

- `POST /api/v1/profiles/extract`
- `GET/PATCH /api/v1/profiles/{profile_id}`
- `POST /api/v1/profiles/{profile_id}/collaborators/discover`
- `GET /api/v1/profiles/{profile_id}/collaborators`
- `POST /api/v1/profiles/{profile_id}/leads/discover`
- `GET /api/v1/profiles/{profile_id}/leads`

Live extraction smoke test:

```powershell
uv run python -m scripts.smoke_profiles
```

Smallwood, IDEO, and AECOM appear only in this acceptance script, never in application logic.
