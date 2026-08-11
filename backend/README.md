# Scout backend

Layered FastAPI application managed with `uv`. It extracts editable profiles and separately discovers collaborators and leads without company-specific vocabularies.

```powershell
uv sync --dev
uv run uvicorn app.main:app --reload
```

No model or search API key is required. Profile extraction runs locally, and discovery uses two keyless public APIs:

- **Collaborators** — [Nominatim](https://nominatim.openstreetmap.org) geocodes the profile's location (falling back to the company name for global firms that publish no address), then [Overpass](https://overpass-api.de) finds nearby firms in adjacent disciplines. Which OpenStreetMap `office=*` tags are queried is chosen at runtime from the profile's own extracted terms.
- **Leads** — the [Grants.gov](https://api.grants.gov) search API for open public funding opportunities.

Both sit behind the `DiscoveryProvider` protocol in `app/services/search_service.py`, so swapping in a keyed web-search provider later is a one-file change.

Please respect the usage policies of these free community services: Nominatim asks for at most one request per second and a descriptive `GEOCODE_USER_AGENT`, and Overpass applies fair-use throttling.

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
