from urllib.parse import urlparse

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.collaborator import Collaborator
from app.models.profile import Profile
from app.services.search_service import (
    EnrichedResult,
    GENERIC_TERMS,
    OverpassProvider,
    SearchService,
)


class CollaboratorService:
    def __init__(self, search: SearchService | None = None):
        self.search = search or SearchService(OverpassProvider())

    async def discover(self, db: Session, profile: Profile, limit: int) -> list[Collaborator]:
        found = await self.search.collect(profile, limit * 3)
        found = [row for row in found if _host(row.website_url) != _host(profile.website_url)]
        candidates = [self._candidate(profile, result) for result in found]
        items = _dedupe_matches([item for item in candidates if item is not None])[:limit]
        db.execute(delete(Collaborator).where(Collaborator.profile_id == profile.id))
        db.add_all(items); db.commit()
        for item in items: db.refresh(item)
        return sorted(items, key=lambda item: -item.match_score)

    @staticmethod
    def list(db: Session, profile_id: str) -> list[Collaborator]:
        return list(db.scalars(select(Collaborator).where(Collaborator.profile_id == profile_id).order_by(Collaborator.match_score.desc())))

    @staticmethod
    def _candidate(profile: Profile, result: EnrichedResult) -> Collaborator | None:
        evidence = f"{result.name} {result.snippet} {result.description}".lower()
        matches = _matches(profile, evidence)
        discipline = result.query.removeprefix("office=").replace("_", " ")
        reasons = [f"Works in {discipline} near {result.location or 'your area'}."]
        if matches:
            reasons.append(f"Shared evidence: {matches[0]}.")
        score = min(100, 45 + len(matches) * 9 + (8 if result.contact_email else 0))
        return Collaborator(
            profile_id=profile.id, name=result.name, website_url=result.website_url,
            description=result.description, collaborator_type="potential collaborator",
            location=result.location, contact_email=result.contact_email, match_score=score,
            match_reasons=reasons, source_url=result.url,
        )


def _matches(profile: Profile, evidence: str) -> list[str]:
    values = [*profile.services, *profile.industries, *profile.capabilities, *profile.keywords]
    company = profile.company_name.lower()
    return [
        value for value in values
        if len(value) >= 5 and value.lower() not in GENERIC_TERMS
        and value.lower() not in company and value.lower() in evidence
    ]


def _tokens(value: str) -> list[str]:
    return [token.lower() for token in value.split() if len(token) >= 4]


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def _dedupe_matches(items: list[Collaborator]) -> list[Collaborator]:
    kept: list[Collaborator] = []
    for item in items:
        tokens = set(_tokens(item.name))
        if any(tokens and len(tokens & set(_tokens(existing.name))) / len(tokens | set(_tokens(existing.name))) >= 0.5 for existing in kept):
            continue
        kept.append(item)
    return kept
