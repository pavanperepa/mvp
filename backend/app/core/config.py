from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Scout API"
    app_version: str = "0.1.0"
    environment: str = "development"
    database_url: str = "sqlite:///./app.db"
    cors_origins: str = "http://localhost:5173"
    # Render assigns hostnames that are not known until deploy time, so match them by pattern.
    cors_origin_regex: str = ""
    scrape_max_pages: int = 5
    search_result_limit: int = 12
    profile_input_character_limit: int = 45000
    search_radius_meters: int = 15000
    geocode_user_agent: str = "ScoutDiscovery/0.1 (+public company discovery)"
    search_api_key: str = ""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
