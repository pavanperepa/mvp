from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.profile import Profile
from app.schemas.profile import ProfileUpdate
from app.services.intelligence_service import IntelligenceProvider, LocalIntelligenceProvider
from app.services.scraper_service import WebScraper


class ProfileService:
    def __init__(self, scraper: WebScraper | None = None, intelligence: IntelligenceProvider | None = None):
        self.scraper = scraper or WebScraper(settings.scrape_max_pages)
        self.intelligence = intelligence or LocalIntelligenceProvider()

    async def extract(self, db: Session, url: str) -> Profile:
        pages = await self.scraper.scrape(url)
        signals = await self.intelligence.extract_profile(pages, url)
        profile = Profile(
            website_url=url,
            source_urls=[page.url for page in pages],
            **signals.model_dump(),
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
        return profile

    @staticmethod
    def get(db: Session, profile_id: str) -> Profile | None:
        return db.get(Profile, profile_id)

    @staticmethod
    def update(db: Session, profile: Profile, changes: ProfileUpdate) -> Profile:
        for field, value in changes.model_dump(exclude_unset=True).items():
            if isinstance(value, list):
                value = list(dict.fromkeys(item.strip() for item in value if item.strip()))
            setattr(profile, field, value)
        db.add(profile)
        db.commit()
        db.refresh(profile)
        return profile
