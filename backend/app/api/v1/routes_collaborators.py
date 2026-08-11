from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.collaborator import CollaboratorDiscoverRequest, CollaboratorResponse
from app.services.collaborator_service import CollaboratorService
from app.services.profile_service import ProfileService

router = APIRouter(prefix="/api/v1/profiles/{profile_id}/collaborators", tags=["collaborators"])
collaborator_service = CollaboratorService()


@router.post("/discover", response_model=list[CollaboratorResponse])
async def discover_collaborators(profile_id: str, request: CollaboratorDiscoverRequest, db: Session = Depends(get_db)) -> list[CollaboratorResponse]:
    profile = ProfileService.get(db, profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return await collaborator_service.discover(db, profile, request.max_results)


@router.get("", response_model=list[CollaboratorResponse])
async def list_collaborators(profile_id: str, db: Session = Depends(get_db)) -> list[CollaboratorResponse]:
    if not ProfileService.get(db, profile_id):
        raise HTTPException(status_code=404, detail="Profile not found")
    return collaborator_service.list(db, profile_id)
