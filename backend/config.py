"""Small environment-based application settings; secrets are read only server-side."""
from dataclasses import dataclass
import ipaddress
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
    rate_limit_enabled: bool
    rate_limit_window_seconds: int
    rate_limit_requests_per_minute: int
    compute_limit_requests_per_minute: int
    explanation_limit_requests_per_minute: int
    explanation_concurrency: int
    max_api_body_bytes: int
    max_api_query_bytes: int
    trusted_proxy_cidrs: tuple[str, ...]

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
        rate_limit_enabled = _bool(values, "IARA_RATE_LIMIT_ENABLED", False)
        if environment == "production" and not rate_limit_enabled:
            raise ValueError("IARA_RATE_LIMIT_ENABLED must be true in production.")
        def positive_int(name, default, maximum):
            try:
                number = int(values.get(name, str(default)))
            except ValueError as error:
                raise ValueError(f"{name} must be an integer.") from error
            if not 1 <= number <= maximum:
                raise ValueError(f"{name} must be between 1 and {maximum}.")
            return number
        trusted_proxy_cidrs = tuple(item.strip() for item in values.get("IARA_TRUSTED_PROXY_CIDRS", "").split(",") if item.strip())
        try:
            for network in trusted_proxy_cidrs:
                ipaddress.ip_network(network, strict=False)
        except ValueError as error:
            raise ValueError("IARA_TRUSTED_PROXY_CIDRS must contain valid IP networks.") from error
        rate_limit_window_seconds = positive_int("IARA_RATE_LIMIT_WINDOW_SECONDS", 60, 3600)
        rate_limit_requests_per_minute = positive_int("IARA_RATE_LIMIT_REQUESTS_PER_MINUTE", 120, 100000)
        compute_limit_requests_per_minute = positive_int("IARA_COMPUTE_LIMIT_REQUESTS_PER_MINUTE", 30, 100000)
        explanation_limit_requests_per_minute = positive_int("IARA_EXPLANATION_LIMIT_REQUESTS_PER_MINUTE", 8, 100000)
        explanation_concurrency = positive_int("IARA_EXPLANATION_CONCURRENCY", 1, 32)
        max_api_body_bytes = positive_int("IARA_MAX_API_BODY_BYTES", 65536, 10_000_000)
        max_api_query_bytes = positive_int("IARA_MAX_API_QUERY_BYTES", 2048, 100_000)
        origins = tuple(origin.rstrip("/") for origin in (item.strip() for item in values.get("IARA_CORS_ORIGINS", "").split(",")) if origin)
        for origin in origins:
            parsed = urlsplit(origin)
            if (parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.path
                    or parsed.query or parsed.fragment or (environment == "production" and parsed.scheme != "https")):
                raise ValueError("IARA_CORS_ORIGINS must contain HTTPS origins in production, without paths.")
        level = values.get("IARA_LOG_LEVEL", "DEBUG" if environment == "development" else "INFO").upper()
        if level not in {"DEBUG", "INFO", "WARNING", "ERROR"}:
            raise ValueError("IARA_LOG_LEVEL must be DEBUG, INFO, WARNING or ERROR.")
        return cls(environment, origins, level, public_demo, rate_limit_enabled, rate_limit_window_seconds,
                   rate_limit_requests_per_minute, compute_limit_requests_per_minute,
                   explanation_limit_requests_per_minute, explanation_concurrency,
                   max_api_body_bytes, max_api_query_bytes, trusted_proxy_cidrs)
