"""App settings. Every value can be overridden with an env var prefixed MOSAIC_ (see .env.example)."""

from pydantic_settings import BaseSettings, SettingsConfigDict

MB = 1024 * 1024
GB = 1024 * MB


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="MOSAIC_", extra="ignore")

    env: str = "dev"  # dev | prod
    database_url: str = "sqlite+aiosqlite:///./mosaic.db"
    auto_create_tables: bool = True

    jwt_secret: str = "dev-only-secret-change-me-in-production-0000"
    jwt_ttl_minutes: int = 60 * 24 * 30

    public_base_url: str = "http://localhost:8000"  # this API
    app_base_url: str = "http://localhost:8081"  # the Expo web app (used in links/emails)

    storage_backend: str = "local"  # local | r2
    local_storage_dir: str = "./.storage"
    r2_endpoint_url: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = "mosaic"

    email_backend: str = "console"  # console | smtp
    email_from: str = "Mosaic Gallery <no-reply@localhost>"
    smtp_host: str = ""
    smtp_port: int = 587  # 587 = STARTTLS, 465 = implicit TLS
    smtp_username: str = ""
    smtp_password: str = ""

    # Product rules (plans, limits, lifetimes)
    max_photo_bytes: int = 25 * MB
    max_cover_bytes: int = 10 * MB  # uploaded album covers (not counted in album storage)
    max_thumb_bytes: int = 1 * MB  # grid thumbnails, made by the app on upload (not counted in album storage)

    # Reports (Google Play user-generated content rules): sent to this address. Required in prod.
    reports_email: str = ""
    report_link_hours: int = 72  # how long the photo link in a report email works (R2 allows up to 7 days)
    max_reports_per_day: int = 30  # per person, against spam
    free_album_limit_bytes: int = 500 * MB
    free_album_max_members: int = 5
    free_albums_per_user: int = 1
    free_album_lifetime_days: int = 7  # free albums are deleted this long after creation
    free_warning_days: tuple[int, ...] = (2, 1)
    premium_warning_days: tuple[int, ...] = (30, 14, 7, 1)
    pending_photo_ttl_days: int = 7
    pending_photo_warning_day: int = 5
    stale_upload_hours: int = 24
    max_folder_depth: int = 3
    premium_storage_steps_gb: tuple[int, ...] = (5, 10, 25, 50, 100)  # the sizes people can pick
    premium_period_days: int = 30
    # Until payments exist, premium albums can only be created/upgraded on a deployed server when this
    # is switched on (e.g. for closed testers). Always allowed when env=dev.
    premium_without_payment: bool = False

    otp_ttl_minutes: int = 10
    otp_max_attempts: int = 5
    otp_max_requests_per_hour: int = 5
    invite_max_password_attempts: int = 5
    invite_attempt_window_minutes: int = 15


settings = Settings()

if settings.env == "prod":
    problems = []
    if settings.jwt_secret == "dev-only-secret-change-me-in-production-0000" or len(settings.jwt_secret) < 32:
        problems.append("MOSAIC_JWT_SECRET must be a random string of at least 32 characters")
    if settings.email_backend != "smtp":
        problems.append("MOSAIC_EMAIL_BACKEND must be smtp (sign-in codes can't be delivered otherwise)")
    if settings.storage_backend != "r2":
        problems.append("MOSAIC_STORAGE_BACKEND must be r2")
    if settings.database_url.startswith("sqlite"):
        problems.append("MOSAIC_DATABASE_URL must point to PostgreSQL")
    if not settings.reports_email:
        problems.append("MOSAIC_REPORTS_EMAIL must be set (where reports of photos and people are sent)")
    if problems:
        raise RuntimeError("Production settings are incomplete:\n- " + "\n- ".join(problems))
