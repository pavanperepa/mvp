import asyncio
import re
from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

from app.core.config import settings
from app.models.profile import Profile
from app.services.scraper_service import ScrapeError, ensure_public_url


NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
PHOTON_URL = "https://photon.komoot.io/api/"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
GRANTS_SEARCH_URL = "https://api.grants.gov/v1/api/search2"
GRANTS_DETAIL_URL = "https://api.grants.gov/v1/api/fetchOpportunity"
GRANTS_PAGE_URL = "https://www.grants.gov/search-results-detail/{id}"

BLOCKED_HOSTS = {
    "bing.com", "google.com", "facebook.com", "instagram.com", "linkedin.com",
    "x.com", "twitter.com", "youtube.com", "pinterest.com", "wikipedia.org",
    "merriam-webster.com", "dictionary.com", "reddit.com",
}

# Generic discipline vocabulary mapped onto OpenStreetMap's fixed `office=*` tag set.
# This is an ontology, not company knowledge — which entries get used is decided at
# runtime from the profile's own extracted terms.
OFFICE_TAGS: dict[str, str] = {
    "architect": "architect", "architecture": "architect", "design": "architect",
    "interior": "architect", "planning": "architect", "urban": "architect",
    "engineer": "engineer", "engineering": "engineer", "structural": "engineer",
    "civil": "engineer", "mechanical": "engineer", "electrical": "engineer",
    "consult": "consulting", "advisory": "consulting", "strategy": "consulting",
    "survey": "surveyor", "construction": "construction_company",
    "contractor": "construction_company", "research": "research",
    "software": "it", "technology": "it", "digital": "it",
    "market": "advertising_agency", "advertis": "advertising_agency",
    "brand": "advertising_agency", "estate": "estate_agent",
    "property": "estate_agent", "financial": "financial", "finance": "financial",
    "insurance": "insurance", "legal": "lawyer", "law": "lawyer",
    "account": "accountant", "logistic": "logistics", "energy": "energy_supplier",
    "recruit": "employment_agency", "staffing": "employment_agency",
}
DEFAULT_OFFICE_TAGS = ("architect", "engineer", "consulting", "company")

GENERIC_TERMS = {
    "projects", "project", "services", "service", "design", "awards", "company",
    "work", "works", "our work", "our projects", "markets", "market", "solutions",
    "about", "about us", "home", "team", "people", "news", "contact", "clients",
}

STATE_CODES = (
    "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO"
    "|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC"
)

_geocode_cache: dict[str, tuple[float, float] | None] = {}


@dataclass
class SearchResult:
    title: str
    url: str
    snippet: str
    query: str


@dataclass
class EnrichedResult(SearchResult):
    name: str
    website_url: str
    description: str
    location: str | None
    contact_email: str | None


class DiscoveryProvider(Protocol):
    """A source of evidence-backed candidates for one profile."""

    async def find(self, profile: Profile, limit: int) -> list[EnrichedResult]: ...


class OverpassProvider:
    """Finds nearby firms in adjacent disciplines via OpenStreetMap. No API key."""

    async def find(self, profile: Profile, limit: int) -> list[EnrichedResult]:
        headers = {"User-Agent": settings.geocode_user_agent}
        async with httpx.AsyncClient(headers=headers, timeout=35, follow_redirects=True) as client:
            point = await self._locate(client, profile)
            if not point:
                return []
            tags = _office_tags(profile)
            radius = settings.search_radius_meters
            elements = await self._query(client, point, tags, radius, limit)
            if len(elements) < 3:
                elements = await self._query(client, point, tags, radius * 3, limit)
            candidates = [row for row in (_from_element(element, profile) for element in elements) if row]
            candidates = _dedupe(candidates)[:limit]
            return await _enrich_all(client, candidates)

    @staticmethod
    async def _locate(client: httpx.AsyncClient, profile: Profile) -> tuple[float, float] | None:
        # Global firms often publish no "City, ST" anywhere, so fall back to the
        # company name — Nominatim indexes offices and resolves it to a real one.
        for place in [*(profile.locations or []), profile.company_name]:
            point = await OverpassProvider._geocode(client, place)
            if point:
                return point
        return None

    @staticmethod
    async def _geocode(client: httpx.AsyncClient, place: str) -> tuple[float, float] | None:
        """Nominatim first, then Photon — Nominatim rate-limits shared datacenter IPs."""
        key = (place or "").strip().lower()
        if not key:
            return None
        if key in _geocode_cache:
            return _geocode_cache[key]
        for lookup in (OverpassProvider._nominatim, OverpassProvider._photon):
            try:
                point = await lookup(client, place)
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                point = None
            if point:
                _geocode_cache[key] = point
                return point
            await asyncio.sleep(1)  # Nominatim asks for at most one request per second.
        _geocode_cache[key] = None
        return None

    @staticmethod
    async def _nominatim(client: httpx.AsyncClient, place: str) -> tuple[float, float] | None:
        response = await client.get(NOMINATIM_URL, params={"q": place, "format": "json", "limit": 1})
        response.raise_for_status()
        rows = response.json()
        return (float(rows[0]["lat"]), float(rows[0]["lon"])) if rows else None

    @staticmethod
    async def _photon(client: httpx.AsyncClient, place: str) -> tuple[float, float] | None:
        response = await client.get(PHOTON_URL, params={"q": place, "limit": 1})
        response.raise_for_status()
        features = response.json().get("features") or []
        if not features:
            return None
        longitude, latitude = features[0]["geometry"]["coordinates"][:2]  # GeoJSON is lon,lat
        return (float(latitude), float(longitude))

    @staticmethod
    async def _query(
        client: httpx.AsyncClient, point: tuple[float, float], tags: str, radius: int, limit: int
    ) -> list[dict]:
        lat, lon = point
        query = (
            f'[out:json][timeout:30];(nwr["office"~"{tags}"]'
            f"(around:{radius},{lat},{lon}););out center {limit * 3};"
        )
        try:
            response = await client.post(OVERPASS_URL, data={"data": query})
            response.raise_for_status()
            return response.json().get("elements", [])
        except (httpx.HTTPError, ValueError):
            return []


class GrantsGovProvider:
    """Finds open public funding opportunities via the keyless Grants.gov API."""

    async def find(self, profile: Profile, limit: int) -> list[EnrichedResult]:
        headers = {"User-Agent": settings.geocode_user_agent, "Content-Type": "application/json"}
        async with httpx.AsyncClient(headers=headers, timeout=25, follow_redirects=True) as client:
            hits: dict[str, tuple[dict, str]] = {}
            for keyword in _keywords(profile, 3):
                for hit in await self._search(client, keyword, limit):
                    hits.setdefault(str(hit.get("id")), (hit, keyword))
            rows = list(hits.values())[:limit]
            details = await asyncio.gather(
                *(self._detail(client, hit.get("id")) for hit, _ in rows), return_exceptions=True
            )
            return [
                _from_opportunity(hit, keyword, detail if isinstance(detail, dict) else {})
                for (hit, keyword), detail in zip(rows, details)
            ]

    @staticmethod
    async def _search(client: httpx.AsyncClient, keyword: str, limit: int) -> list[dict]:
        try:
            response = await client.post(
                GRANTS_SEARCH_URL,
                json={"rows": limit, "keyword": keyword, "oppStatuses": "forecasted|posted"},
            )
            response.raise_for_status()
            return response.json().get("data", {}).get("oppHits", []) or []
        except (httpx.HTTPError, ValueError):
            return []

    @staticmethod
    async def _detail(client: httpx.AsyncClient, identifier) -> dict:
        try:
            response = await client.post(GRANTS_DETAIL_URL, json={"opportunityId": int(identifier)})
            response.raise_for_status()
            return response.json().get("data", {}).get("synopsis", {}) or {}
        except (httpx.HTTPError, ValueError, TypeError):
            return {}


class SearchService:
    """Delegates to a keyless provider; swap the provider to change the evidence source."""

    def __init__(self, provider: DiscoveryProvider | None = None):
        self.provider = provider or OverpassProvider()

    async def collect(self, profile: Profile, limit: int) -> list[EnrichedResult]:
        return await self.provider.find(profile, limit)


def _office_tags(profile: Profile) -> str:
    terms = [*profile.collaborator_types, *profile.services, *profile.industries, *profile.expertise]
    tags = {tag for term in terms for cue, tag in OFFICE_TAGS.items() if cue in term.lower()}
    return "|".join(sorted(tags) or DEFAULT_OFFICE_TAGS)


def _keywords(profile: Profile, count: int) -> list[str]:
    values = [*profile.services, *profile.industries, *profile.expertise, *profile.keywords]
    picked = [
        value for value in _unique(values)
        if len(value) >= 5 and value.lower() not in GENERIC_TERMS
    ]
    return picked[:count] or [profile.company_name]


def _from_element(element: dict, profile: Profile) -> EnrichedResult | None:
    tags = element.get("tags", {})
    name = (tags.get("name") or "").strip()
    website = (tags.get("website") or tags.get("contact:website") or "").strip()
    if not name or not website or not website.startswith(("http://", "https://")):
        return None
    if _blocked(website) or _host(website) == _host(profile.website_url):
        return None
    parsed = urlparse(website)
    city = tags.get("addr:city") or (profile.locations[0] if profile.locations else None)
    state = tags.get("addr:state")
    return EnrichedResult(
        title=name,
        url=website,
        snippet=f"{tags.get('office', 'company').replace('_', ' ')} in {city or 'the area'}",
        query=f"office={tags.get('office')}",
        name=name[:250],
        website_url=f"{parsed.scheme}://{parsed.netloc}",
        description="",
        location=f"{city}, {state}" if city and state else city,
        contact_email=None,
    )


def _from_opportunity(hit: dict, keyword: str, synopsis: dict) -> EnrichedResult:
    identifier = hit.get("id")
    url = GRANTS_PAGE_URL.format(id=identifier)
    description = BeautifulSoup(synopsis.get("synopsisDesc") or "", "html.parser").get_text(" ", strip=True)
    agency = synopsis.get("agencyName") or hit.get("agency") or hit.get("agencyCode") or ""
    close = hit.get("closeDate")
    title = (hit.get("title") or "").strip()
    return EnrichedResult(
        title=title,
        url=url,
        snippet=" ".join(filter(None, [agency, f"closes {close}" if close else ""])),
        query=keyword,
        name=title[:250] or f"Opportunity {identifier}",
        website_url=url,
        description=(description or f"{agency} opportunity {hit.get('number', '')}".strip())[:1000],
        location=_location(f"{agency} {synopsis.get('agencyAddressDesc', '')}"),
        contact_email=synopsis.get("agencyContactEmail") or None,
    )


async def _enrich_all(client: httpx.AsyncClient, rows: list[EnrichedResult]) -> list[EnrichedResult]:
    details = await asyncio.gather(
        *(_fetch_site(client, row.website_url) for row in rows), return_exceptions=True
    )
    for row, detail in zip(rows, details):
        if isinstance(detail, tuple):
            description, email = detail
            row.description = description or row.snippet
            row.contact_email = row.contact_email or email
        else:
            row.description = row.snippet
    return rows


async def _fetch_site(client: httpx.AsyncClient, url: str) -> tuple[str, str | None]:
    await ensure_public_url(url)
    response = await client.get(url)
    response.raise_for_status()
    if "text/html" not in response.headers.get("content-type", ""):
        return "", None
    soup = BeautifulSoup(response.text, "html.parser")
    meta = soup.find("meta", attrs={"name": "description"})
    description = str(meta.get("content", "")).strip() if meta else ""
    if not description:
        description = next(
            (text for node in soup.select("main p, article p, body p")
             if len(text := node.get_text(" ", strip=True)) >= 60),
            "",
        )
    text = soup.get_text(" ", strip=True)[:100000]
    email = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", text)
    return description[:1000], email.group(0) if email else None


def _blocked(url: str) -> bool:
    host = _host(url)
    return not host or any(host == blocked or host.endswith(f".{blocked}") for blocked in BLOCKED_HOSTS)


def _dedupe(rows: list[EnrichedResult]) -> list[EnrichedResult]:
    unique: dict[str, EnrichedResult] = {}
    for row in rows:
        unique.setdefault(_host(row.website_url), row)
    return list(unique.values())


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def _location(text: str) -> str | None:
    match = re.search(rf"\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s(?:{STATE_CODES}))\b", text)
    return match.group(1) if match else None


def _unique(values) -> list[str]:
    return list(dict.fromkeys(value.strip() for value in values if value and value.strip()))


__all__ = [
    "DiscoveryProvider",
    "EnrichedResult",
    "GrantsGovProvider",
    "OverpassProvider",
    "SearchResult",
    "SearchService",
]
