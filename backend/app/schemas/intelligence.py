from pydantic import BaseModel, Field


class ProfileSignals(BaseModel):
    company_name: str
    summary: str
    industries: list[str]
    services: list[str]
    expertise: list[str]
    capabilities: list[str]
    project_types: list[str]
    locations: list[str]
    target_customers: list[str]
    collaborator_types: list[str]
    keywords: list[str]


class DiscoveryCandidate(BaseModel):
    name: str
    website_url: str
    description: str
    entity_type: str
    location: str | None = None
    contact_email: str | None = None
    match_score: int = Field(ge=0, le=100)
    match_reasons: list[str]
    intent_signals: list[str]
    source_url: str


class DiscoveryCandidates(BaseModel):
    candidates: list[DiscoveryCandidate]
