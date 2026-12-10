from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    app_name: str = "Karnataka Local Event Crowd Level Predictor API"
    app_env: str = "development"
    database_url: str = f"sqlite:///{BASE_DIR / 'karnataka_crowd.db'}"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    ml_artifacts_dir: str = str(BASE_DIR / "ml_artifacts")
    auto_seed: bool = True

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins or ["*"]

    @property
    def normalized_database_url(self) -> str:
        # Handle Render/Heroku postgres:// prefix automatically
        if self.database_url.startswith("postgres://"):
            return self.database_url.replace("postgres://", "postgresql://", 1)
        return self.database_url


@lru_cache
def get_settings() -> Settings:
    return Settings()
