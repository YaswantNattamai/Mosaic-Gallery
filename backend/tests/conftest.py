import hashlib
import os
import re
from dataclasses import dataclass

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.db import Base, get_session, make_engine
from app.mailer import ConsoleMailer, set_mailer
from app.main import app
from app.storage import LocalStorage, set_storage


@dataclass
class Env:
    client: AsyncClient
    mailer: ConsoleMailer
    sessions: async_sessionmaker

    async def login(self, email: str) -> dict:
        r = await self.client.post("/auth/otp/request", json={"email": email})
        assert r.status_code == 204, r.text
        code = re.search(r"\b(\d{6})\b", self.mailer.outbox[-1].body).group(1)
        r = await self.client.post("/auth/otp/verify", json={"email": email, "code": code})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    async def album(self, headers: dict, plan: str = "free", name: str = "Trip", **extra) -> dict:
        r = await self.client.post("/albums", json={"name": name, "plan": plan, **extra}, headers=headers)
        assert r.status_code == 201, r.text
        return r.json()

    async def invite_and_join(self, owner: dict, album_id: str, joiner: dict, role: str = "admin") -> None:
        r = await self.client.post(f"/albums/{album_id}/invites", json={"role": role}, headers=owner)
        assert r.status_code == 201, r.text
        r = await self.client.post(f"/invites/{r.json()['token']}/join", json={}, headers=joiner)
        assert r.status_code == 200, r.text

    async def upload(self, headers: dict, album_id: str, data: bytes, **meta) -> dict:
        body = {
            "content_type": "image/jpeg",
            "size_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "width": 400,
            "height": 300,
            **meta,
        }
        r = await self.client.post(f"/albums/{album_id}/photos", json=body, headers=headers)
        assert r.status_code == 201, r.text
        ticket = r.json()
        r = await self.client.put(ticket["upload_url"], content=data, headers=ticket["upload_headers"])
        assert r.status_code == 200, r.text
        r = await self.client.post(f"/albums/{album_id}/photos/{ticket['photo']['id']}/complete", headers=headers)
        assert r.status_code == 200, r.text
        return r.json()


@pytest_asyncio.fixture
async def env(tmp_path):
    # Set MOSAIC_TEST_DATABASE_URL to run against Postgres (tables are dropped and recreated).
    url = os.environ.get("MOSAIC_TEST_DATABASE_URL") or f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}"
    engine = make_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def _session():
        async with sessions() as s:
            yield s

    app.dependency_overrides[get_session] = _session
    set_storage(LocalStorage(str(tmp_path / "storage"), "http://testserver"))
    mailer = ConsoleMailer()
    set_mailer(mailer)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        yield Env(client, mailer, sessions)

    app.dependency_overrides.clear()
    set_storage(None)
    set_mailer(None)
    await engine.dispose()
