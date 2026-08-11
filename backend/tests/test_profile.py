import asyncio

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.schemas.intelligence import ProfileSignals
from app.schemas.profile import ProfileUpdate
from app.services.profile_service import ProfileService
from app.services.scraper_service import WebScraper


HTML = """<html><head><title>Northstar Design</title></head><body><main>
<h1>Designing places for people</h1><p>Public company description used by the test provider.</p>
</main></body></html>"""


class FakeScraper:
    async def scrape(self, url: str):
        return [WebScraper.parse(url, HTML)]


class FakeIntelligence:
    async def extract_profile(self, pages, website_url):
        assert pages[0].title == "Northstar Design"
        return ProfileSignals(
            company_name="Northstar Design", summary="A multidisciplinary design company.",
            industries=["Hospitality"], services=["Architecture", "Interior Design"],
            expertise=["Place design"], capabilities=["Planning"], project_types=["Renovation"],
            locations=["Austin, TX"], target_customers=["Property developers"],
            collaborator_types=["Engineering consultancies"], keywords=["Hospitality design"],
        )


def test_extract_persist_and_edit_profile():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        service = ProfileService(FakeScraper(), FakeIntelligence())
        profile = asyncio.run(service.extract(db, "https://northstar.example/about"))
        assert profile.company_name == "Northstar Design"
        assert profile.services == ["Architecture", "Interior Design"]
        updated = service.update(db, profile, ProfileUpdate(services=["Architecture"], industries=[]))
        assert updated.services == ["Architecture"]
        assert updated.industries == []
