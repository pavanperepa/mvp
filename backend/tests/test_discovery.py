import asyncio

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models.profile import Profile
from app.services.collaborator_service import CollaboratorService
from app.services.lead_service import LeadService
from app.services.search_service import EnrichedResult, SearchService


class FakeCollaboratorProvider:
    """A nearby firm that never mentions the profile's own company name."""

    async def find(self, profile, limit):
        return [EnrichedResult(
            title="BuildRight Engineering", url="https://buildright.example",
            snippet="engineer in Austin", query="office=engineer",
            name="BuildRight Engineering", website_url="https://buildright.example",
            description="A structural engineering partner firm delivering product strategy support.",
            location="Austin, TX", contact_email="hello@buildright.example",
        )]


class FakeLeadProvider:
    async def find(self, profile, limit):
        return [EnrichedResult(
            title="City Center RFP", url="https://grants.example/1",
            snippet="City of Austin closes 2026-01-01", query="Product Strategy",
            name="City Center RFP", website_url="https://grants.example/1",
            description="Request for proposals seeking product strategy services for renovation.",
            location="Austin, TX", contact_email="rfp@city.example",
        )]


def _profile(db: Session) -> Profile:
    profile = Profile(
        company_name="Northstar", website_url="https://northstar.example", summary="",
        industries=[], services=["Product Strategy"], expertise=[], capabilities=[],
        project_types=[], locations=["Austin, TX"], target_customers=[],
        collaborator_types=[], keywords=[], source_urls=[],
    )
    db.add(profile); db.commit(); db.refresh(profile)
    return profile


def test_collaborators_and_leads_are_separate_resources():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        profile = _profile(db)
        collaborators = asyncio.run(
            CollaboratorService(SearchService(FakeCollaboratorProvider())).discover(db, profile, 3)
        )
        leads = asyncio.run(
            LeadService(SearchService(FakeLeadProvider())).discover(db, profile, 3)
        )
        assert collaborators[0].collaborator_type == "potential collaborator"
        assert leads[0].entity_type == "opportunity"
        assert "Rfp" in leads[0].intent_signals


def test_collaborator_qualifies_without_mentioning_the_company():
    """The old matcher required the profile's own name in the evidence, which returned nothing."""
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        profile = _profile(db)
        collaborators = asyncio.run(
            CollaboratorService(SearchService(FakeCollaboratorProvider())).discover(db, profile, 3)
        )
        assert collaborators, "a nearby firm should qualify without naming the profile company"
        assert "northstar" not in collaborators[0].description.lower()
        assert collaborators[0].website_url == "https://buildright.example"
        assert collaborators[0].match_reasons
