from typing import List
from dotenv import dotenv_values
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

config = dotenv_values(".env")


def validate_jwt_secret_key(value: str) -> str:
    if len(value.encode("utf-8")) < 32:
        raise ValueError("SECRET_KEY must be at least 32 bytes.")
    return value


def validate_jwt_algorithm(value: str) -> str:
    if value not in {"HS256", "HS384", "HS512"}:
        raise ValueError("ALGORITHM must be HS256, HS384, or HS512.")
    return value


class Settings(BaseSettings):
    PROJECT_NAME: str = "PulseLIMS Advanced Cloud API"
    DESCRIPTION: str = "PulseLIMS API for managing laboratory information and patient data."
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    DOCS_URL: str = "/docs"
    REDOC_URL: str = "/redoc"
    DEBUG: bool = False
    SECRET_KEY: str = config.get('SECRET_KEY')
    DUMMY_HASH: str = config.get('DUMMY_HASH')
    ALGORITHM: str = config.get('ALGORITHM')
    ORIGINS: str = config.get('ORIGINS')
    ACCESS_TOKEN_EXPIRE_MINUTES: int = config.get('ACCESS_TOKEN_EXPIRE_MINUTES')
    DATABASE_URL: str = config.get('DATABASE_URL')

    MAIL_USERNAME: str = config.get('MAIL_USERNAME')
    MAIL_PASSWORD: str =config.get('MAIL_PASSWORD')
    MAIL_FROM: str =config.get('MAIL_FROM')
    MAIL_PORT: str =config.get('MAIL_PORT')
    MAIL_SERVER: str =config.get('MAIL_SERVER')
    GOOGLE_MAIL_WEBHOOK: str = config.get('GOOGLE_MAIL_WEBHOOK')
    GOOGLE_MAIL_TOKEN: str = config.get('GOOGLE_MAIL_TOKEN')
    GOOGLE_CLIENT_ID: str | None = config.get('GOOGLE_CLIENT_ID')
    FRONTEND_URL: str = "http://localhost:3000"
    ADMIN_PORTAL_ENABLED: bool = False
    ADMIN_PORTAL_ORIGINS: str = ""

    model_config = SettingsConfigDict(env_file=".env", case_sensitive = True, extra="ignore")

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, value: str) -> str:
        return validate_jwt_secret_key(value)

    @field_validator("ALGORITHM")
    @classmethod
    def validate_algorithm(cls, value: str) -> str:
        return validate_jwt_algorithm(value)

    @property
    def get_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.ORIGINS.split(",")]

    # class Config:
    #     case_sensitive = True
    #     env_file = ".env"
    
settings = Settings()