from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.lead import LeadDiscoverRequest, LeadResponse
from app.services.lead_service import LeadService
from app.services.profile_service import ProfileService

router = APIRouter(prefix="/api/v1/profiles/{profile_id}/leads", tags=["leads"])
lead_service = LeadService()


@router.post("/discover", response_model=list[LeadResponse])
async def discover_leads(profile_id: str, request: LeadDiscoverRequest, db: Session = Depends(get_db)) -> list[LeadResponse]:
    profile = ProfileService.get(db, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return await lead_service.discover(db, profile, request.max_results)


@router.get("", response_model=list[LeadResponse])
async def list_leads(profile_id: str, db: Session = Depends(get_db)) -> list[LeadResponse]:
    if not ProfileService.get(db, profile_id):
        raise HTTPException(status_code=404, detail="Profile not found")
    return lead_service.list(db, profile_id)
