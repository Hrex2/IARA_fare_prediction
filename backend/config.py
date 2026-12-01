"""Small environment-based application settings; secrets are read only server-side."""
from dataclasses import dataclass
import os
from urllib.parse import urlsplit


def _bool(values, name, default):
    value = values.get(name)
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized not in {"true", "false"}:
        raise ValueError(f"{name} must be true or false.")
    return normalized == "true"


@dataclass(frozen=True)
class AppSettings:
    environment: str
    cors_origins: tuple[str, ...]
    log_level: str
    public_demo: bool

    @classmethod
    def from_env(cls, values=None):
        values = os.environ if values is None else values
        environment = values.get("IARA_ENV", "development").strip().lower()
        if environment not in {"development", "production"}:
            raise ValueError("IARA_ENV must be development or production.")
        if environment == "production" and "IARA_PUBLIC_DEMO" not in values:
            raise ValueError("IARA_PUBLIC_DEMO must be explicitly set to true in production.")
        public_demo = _bool(values, "IARA_PUBLIC_DEMO", False)
        if environment == "production" and not public_demo:
            raise ValueError("IARA_PUBLIC_DEMO must be true in production until private watch ownership exists.")
        origins = tuple(origin.rstrip("/") for origin in (item.strip() for item in values.get("IARA_CORS_ORIGINS", "").split(",")) if origin)
        for origin in origins:
            parsed = urlsplit(origin)
            if (parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.path
                    or parsed.query or parsed.fragment or (environment == "production" and parsed.scheme != "https")):
                raise ValueError("IARA_CORS_ORIGINS must contain HTTPS origins in production, without paths.")
        level = values.get("IARA_LOG_LEVEL", "DEBUG" if environment == "development" else "INFO").upper()
        if level not in {"DEBUG", "INFO", "WARNING", "ERROR"}:
            raise ValueError("IARA_LOG_LEVEL must be DEBUG, INFO, WARNING or ERROR.")
        return cls(environment, origins, level, public_demo)
