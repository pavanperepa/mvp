from pydantic import BaseModel, ConfigDict, Field


class CollaboratorDiscoverRequest(BaseModel):
    max_results: int = Field(default=8, ge=1, le=20)


class CollaboratorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    profile_id: str
    name: str
    website_url: str
    description: str
    collaborator_type: str
    location: str | None
    contact_email: str | None
    match_score: int
    match_reasons: list[str]
    source_url: str
