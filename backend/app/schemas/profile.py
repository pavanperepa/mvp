from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class ProfileExtractRequest(BaseModel):
    url: HttpUrl


class ProfileUpdate(BaseModel):
    company_name: str | None = Field(default=None, min_length=1, max_length=200)
    summary: str | None = Field(default=None, max_length=2000)
    industries: list[str] | None = None
    services: list[str] | None = None
    expertise: list[str] | None = None
    capabilities: list[str] | None = None
    project_types: list[str] | None = None
    locations: list[str] | None = None
    target_customers: list[str] | None = None
    collaborator_types: list[str] | None = None
    keywords: list[str] | None = None


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    company_name: str
    website_url: str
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
    source_urls: list[str]
    created_at: datetime
    updated_at: datetime
