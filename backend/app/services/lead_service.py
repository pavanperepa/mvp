from urllib.parse import urlparse

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.lead import Lead
from app.models.profile import Profile
from app.services.search_service import (
    EnrichedResult,
    GENERIC_TERMS,
    GrantsGovProvider,
    SearchService,
)


INTENT_WORDS = (
    "rfp", "rfq", "request for proposal", "request for qualification", "procurement",
    "solicitation", "seeking", "funding", "grant", "award", "expansion",
    "renovation", "construction", "development", "modernization",
)


class LeadService:
    def __init__(self, search: SearchService | None = None):
        self.search = search or SearchService(GrantsGovProvider())

    async def discover(self, db: Session, profile: Profile, limit: int) -> list[Lead]:
        found = await self.search.collect(profile, limit * 2)
        found = [row for row in found if _host(row.url) != _host(profile.website_url)]
        candidates = [self._candidate(profile, result) for result in found]
        items = [item for item in candidates if item is not None][:limit]
        db.execute(delete(Lead).where(Lead.profile_id == profile.id))
        db.add_all(items); db.commit()
        for item in items: db.refresh(item)
        return sorted(items, key=lambda item: -item.match_score)

    @staticmethod
    def list(db: Session, profile_id: str) -> list[Lead]:
        return list(db.scalars(select(Lead).where(Lead.profile_id == profile_id).order_by(Lead.match_score.desc())))

    @staticmethod
    def _candidate(profile: Profile, result: EnrichedResult) -> Lead | None:
        evidence = f"{result.name} {result.snippet} {result.description}".lower()
        values = [*profile.services, *profile.industries, *profile.capabilities, *profile.keywords]
        company = profile.company_name.lower()
        matches = [
            value for value in values
            if len(value) >= 5 and value.lower() not in GENERIC_TERMS
            and value.lower() not in company and value.lower() in evidence
        ]
        intents = [word for word in INTENT_WORDS if word in evidence]
        if not intents:
            return None
        score = min(100, 30 + len(matches) * 9 + len(intents) * 8)
        reasons = [f"Opportunity signal: {intents[0]}."]
        if matches:
            reasons.insert(0, f"Matches profile evidence: {matches[0]}.")
        elif result.query:
            reasons.insert(0, f"Surfaced by profile term: {result.query}.")
        return Lead(
            profile_id=profile.id, name=result.name, website_url=result.website_url,
            description=result.description, entity_type="opportunity", location=result.location,
            contact_email=result.contact_email, match_score=score,
            match_reasons=reasons,
            intent_signals=[value.title() for value in intents], source_url=result.url,
        )


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")
