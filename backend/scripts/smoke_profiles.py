import asyncio
import json
import sys

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.services.profile_service import ProfileService


ACCEPTANCE_URLS = [
    "https://smallwood-us.com/about-us/",
    "https://www.ideo.com/about",
    "https://aecom.com/about-us/",
]


async def main(urls: list[str]) -> None:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        service = ProfileService()
        for url in urls:
            try:
                profile = await service.extract(db, url)
                print(json.dumps({
                    "url": url,
                    "company_name": profile.company_name,
                    "services": profile.services,
                    "industries": profile.industries,
                    "capabilities": profile.capabilities,
                    "target_customers": profile.target_customers,
                    "collaborator_types": profile.collaborator_types,
                }, indent=2))
            except Exception as exc:
                print(json.dumps({"url": url, "error": str(exc)}, indent=2))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:] or ACCEPTANCE_URLS))
