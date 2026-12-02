from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (registers tables)
from .config import settings
from .db import Base, engine
from .routers import albums, auth, folders, invites, local_storage, photos, reports, tags


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Dev convenience only. Production schema changes go through Alembic: `alembic upgrade head`.
    if settings.auto_create_tables and settings.env == "dev":
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(title="Mosaic Gallery API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.app_base_url, "http://localhost:8081", "http://localhost:19006"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth, albums, folders, photos, tags, invites, reports):
    app.include_router(r.router)
app.include_router(albums.plans_router)
if settings.storage_backend == "local":
    app.include_router(local_storage.router)


@app.get("/health", tags=["meta"])
async def health() -> dict:
    return {"ok": True}
