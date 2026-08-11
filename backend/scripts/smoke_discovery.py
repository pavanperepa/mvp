import asyncio
import json
import sys

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.services.collaborator_service import CollaboratorService
from app.services.lead_service import LeadService
from app.services.profile_service import ProfileService


async def main(url: str) -> None:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        profile = await ProfileService().extract(db, url)
        collaborators = await CollaboratorService().discover(db, profile, 3)
        leads = await LeadService().discover(db, profile, 3)
        print(json.dumps({
            "company": profile.company_name,
            "collaborators": [{"name": item.name, "score": item.match_score, "source": item.source_url} for item in collaborators],
            "leads": [{"name": item.name, "score": item.match_score, "source": item.source_url} for item in leads],
        }, indent=2))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "https://smallwood-us.com/about-us/"))
