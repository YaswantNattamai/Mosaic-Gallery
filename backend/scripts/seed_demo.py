"""Fill a dev database with a demo album, for trying the app locally.

    cd backend
    .venv/Scripts/python -m scripts.seed_demo            # uses MOSAIC_DATABASE_URL / storage settings

Signs in demo users through the real API (in-process), creates "Kyoto Trip" with folders and
tagged photos from ../design/img, adds two uploads waiting for review, and prints a sign-in token
for creator@example.com so a browser session can be seeded without email.
"""

import asyncio
import hashlib
import re
import struct
import sys
from pathlib import Path

from httpx import ASGITransport, AsyncClient

from app.db import Base, engine
from app.mailer import ConsoleMailer, set_mailer
from app.main import app

IMG = Path(__file__).resolve().parents[2] / "design" / "img"

PHOTOS = [  # file, title, tags, folder, taken, description
    ("lantern", "Giou-ji moss courtyard", ["moss", "temple"], "Tenryu-ji", "2026-11-02T09:10:00", "The whole courtyard is moss. We were the only people there before 9."),
    ("bamboo", "Sagano bamboo canopy", ["bamboo", "rahul"], "Bamboo Grove", "2026-11-02T07:40:00", "Looking straight up from the middle of the path."),
    ("veranda", "Tenryu-ji Sogenchi garden", ["garden", "temple"], "Tenryu-ji", "2026-11-03T11:05:00", ""),
    ("pond", "Zen garden pond and pavilion", ["garden", "rahul", "priya"], "Tenryu-ji", "2026-11-03T08:30:00", "Stepping stones across the pond toward the old tea pavilion, framed by moss banks and soft morning light."),
    ("eaves", "Daikaku-ji gate eaves", ["architecture"], "Tenryu-ji", "2026-11-04T15:20:00", "Joinery without a single nail."),
    ("rakan", "Otagi rakan statues", ["temple", "priya"], "Otagi", "2026-11-04T13:00:00", "1,200 statues, every face different."),
    ("temple", "Temple in the moss garden", ["temple", "moss"], None, "2026-11-01T17:45:00", ""),
    ("road", "Drive back to Osaka", ["road", "rahul", "priya"], None, "2026-11-05T18:10:00", "Last evening of the trip."),
]
PENDING = [("path", "Bamboo path at dawn", ["bamboo", "morning"], "Shot at 6:30 before the crowds."),
           ("statues", "Otagi statues, close up", ["temple", "priya"], "")]


def jpeg_size(data: bytes) -> tuple[int, int]:
    i = 2
    while i < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", data[i + 5:i + 9])
            return w, h
        i += 2 + length
    raise ValueError("not a JPEG")


async def main() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    mailer = ConsoleMailer()
    set_mailer(mailer)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://seed") as c:
        async def login(email: str, name: str) -> dict:
            await c.post("/auth/otp/request", json={"email": email})
            code = re.search(r"\b(\d{6})\b", mailer.outbox[-1].body).group(1)
            r = await c.post("/auth/otp/verify", json={"email": email, "code": code})
            h = {"Authorization": f"Bearer {r.json()['access_token']}"}
            await c.patch("/me", json={"name": name}, headers=h)
            return h | {"_token": r.json()["access_token"]}

        async def upload(h: dict, aid: str, name: str, **meta) -> None:
            data = (IMG / f"{name}.jpg").read_bytes()
            w, hgt = jpeg_size(data)
            body = {"content_type": "image/jpeg", "size_bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "width": w, "height": hgt, **meta}
            r = await c.post(f"/albums/{aid}/photos", json=body, headers=auth(h))
            if r.status_code == 409:
                return
            r.raise_for_status()
            t = r.json()
            (await c.put(t["upload_url"], content=data, headers=t["upload_headers"])).raise_for_status()
            (await c.post(f"/albums/{aid}/photos/{t['photo']['id']}/complete", headers=auth(h))).raise_for_status()

        auth = lambda h: {"Authorization": h["Authorization"]}  # noqa: E731
        creator = await login("creator@example.com", "Demo Creator")
        ananya = await login("ananya@example.com", "Ananya")

        existing = [a for a in (await c.get("/albums", headers=auth(creator))).json() if a["name"] == "Kyoto Trip"]
        if existing:
            aid = existing[0]["id"]
        else:
            r = await c.post("/albums", json={"name": "Kyoto Trip", "plan": "free"}, headers=auth(creator))
            r.raise_for_status()
            aid = r.json()["id"]
            inv = (await c.post(f"/albums/{aid}/invites", json={"role": "admin"}, headers=auth(creator))).json()
            await c.post(f"/invites/{inv['token']}/join", json={}, headers=auth(ananya))
            folders = {}
            for name in ("Bamboo Grove", "Tenryu-ji", "Otagi"):
                folders[name] = (await c.post(f"/albums/{aid}/folders", json={"name": name}, headers=auth(creator))).json()["id"]
            for f, title, tags, folder, taken, desc in PHOTOS:
                await upload(creator, aid, f, title=title, tags=tags, folder_id=folders.get(folder), taken_at=taken + "Z", description=desc)
            for f, title, tags, desc in PENDING:
                await upload(ananya, aid, f, title=title, tags=tags, description=desc)
            await c.post("/albums", json={"name": "Design Sprint Notes", "plan": "premium"}, headers=auth(creator))

    print(f"album_id={aid}")
    print(f"token={creator['_token']}")


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
