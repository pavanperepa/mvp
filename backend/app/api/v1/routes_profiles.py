from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.profile import ProfileExtractRequest, ProfileResponse, ProfileUpdate
from app.services.profile_service import ProfileService
from app.services.scraper_service import ScrapeError

router = APIRouter(prefix="/api/v1/profiles", tags=["profiles"])
profile_service = ProfileService()


@router.post("/extract", response_model=ProfileResponse, status_code=201)
async def extract_profile(request: ProfileExtractRequest, db: Session = Depends(get_db)) -> ProfileResponse:
    try:
        return await profile_service.extract(db, str(request.url))
    except (ScrapeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail="The website could not be read") from exc


@router.get("/{profile_id}", response_model=ProfileResponse)
async def get_profile(profile_id: str, db: Session = Depends(get_db)) -> ProfileResponse:
    profile = profile_service.get(db, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile


@router.patch("/{profile_id}", response_model=ProfileResponse)
async def update_profile(profile_id: str, request: ProfileUpdate, db: Session = Depends(get_db)) -> ProfileResponse:
    profile = profile_service.get(db, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile_service.update(db, profile, request)
