from datetime import timedelta

from sqlalchemy import select

from app.jobs import run_maintenance
from app.models import Album, Photo, utcnow


async def _set(env, model, id_, **values):
    async with env.sessions() as s:
        obj = await s.get(model, id_)
        for k, v in values.items():
            setattr(obj, k, v)
        await s.commit()


async def _run(env, now):
    async with env.sessions() as s:
        return await run_maintenance(s, now=now)


async def test_free_album_warnings_then_deletion_7_days_after_creation(env):
    c = await env.login("c@x.com")
    album = await env.album(c, name="Goa")
    await env.upload(c, album["id"], b"pic")
    start = utcnow()
    await _set(env, Album, album["id"], created_at=start)
    env.mailer.outbox.clear()

    report = await _run(env, start + timedelta(days=3))
    assert report.albums_warned == [] and env.mailer.outbox == []

    report = await _run(env, start + timedelta(days=5, hours=1))  # < 2 days left
    assert report.albums_warned == [album["id"]]
    assert "2 days" in env.mailer.outbox[-1].subject

    report = await _run(env, start + timedelta(days=5, hours=2))  # same warning is not resent
    assert report.albums_warned == []

    report = await _run(env, start + timedelta(days=6, hours=1))
    assert "1 day" in env.mailer.outbox[-1].subject

    report = await _run(env, start + timedelta(days=7, minutes=1))
    assert report.albums_deleted == [album["id"]]
    assert "deleted" in env.mailer.outbox[-1].subject
    async with env.sessions() as s:
        assert await s.get(Album, album["id"]) is None
        assert (await s.scalars(select(Photo))).all() == []


async def test_opening_a_free_album_does_not_extend_it(env):
    c = await env.login("c@x.com")
    album = await env.album(c)
    created = utcnow() - timedelta(days=6, hours=23)
    await _set(env, Album, album["id"], created_at=created)
    r = await env.client.get(f"/albums/{album['id']}", headers=c)  # someone opens it
    assert r.json()["expires_at"].startswith((created + timedelta(days=7)).isoformat()[:16])
    report = await _run(env, utcnow() + timedelta(hours=2))
    assert report.albums_deleted == [album["id"]]


async def test_expires_at_for_each_plan(env):
    c = await env.login("c@x.com")
    free = await env.album(c)
    premium = await env.album(c, plan="premium", name="P")
    from datetime import datetime
    gap = datetime.fromisoformat(free["expires_at"]) - datetime.fromisoformat(free["created_at"])
    assert gap == timedelta(days=7)
    assert premium["expires_at"] == premium["paid_until"]


async def test_pending_photos_warned_then_deleted(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a)
    p = await env.upload(a, aid, b"waiting")
    uploaded = utcnow()
    await _set(env, Photo, p["id"], created_at=uploaded)
    env.mailer.outbox.clear()

    now = uploaded + timedelta(days=5, hours=1)
    await _set(env, Album, aid, created_at=now - timedelta(days=1))
    report = await _run(env, now)
    assert report.pending_warned == 1 and len(env.mailer.outbox) == 2  # creator + admin

    now = uploaded + timedelta(days=7, hours=1)
    await _set(env, Album, aid, created_at=now - timedelta(days=1))
    report = await _run(env, now)
    assert report.pending_deleted == 1
    async with env.sessions() as s:
        assert await s.get(Photo, p["id"]) is None
        assert (await s.get(Album, aid)).storage_used_bytes == 0


async def test_premium_warning_schedule(env):
    c = await env.login("c@x.com")
    album = await env.album(c, plan="premium")
    end = utcnow() + timedelta(days=60)
    await _set(env, Album, album["id"], paid_until=end)

    subjects = []
    for days_left in (45, 29, 20, 13, 6, 0.5):
        env.mailer.outbox.clear()
        await _run(env, end - timedelta(days=days_left))
        subjects += [m.subject for m in env.mailer.outbox]
    assert [s.split(" in ")[-1] for s in subjects] == ["30 days", "14 days", "7 days", "1 day"]

    report = await _run(env, end + timedelta(minutes=1))
    assert report.albums_deleted == [album["id"]]


async def test_stale_uploads_cleaned(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    body = {"content_type": "image/jpeg", "size_bytes": 5, "sha256": "a" * 64, "width": 1, "height": 1}
    ticket = (await env.client.post(f"/albums/{aid}/photos", json=body, headers=c)).json()
    report = await _run(env, utcnow() + timedelta(hours=25))
    assert report.stale_uploads_removed == 1
    async with env.sessions() as s:
        assert await s.get(Photo, ticket["photo"]["id"]) is None


async def test_warning_email_links_open_the_album(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    created = utcnow()
    await _set(env, Album, aid, created_at=created)
    env.mailer.outbox.clear()
    await _run(env, created + timedelta(days=5, hours=1))  # 2 days left
    body = env.mailer.outbox[-1].body
    assert f"/album/{aid}\n" in body  # the app's album page (it used to say /albums/, which doesn't exist)
    assert f"/album/{aid}/settings" in body  # upgrade link for free albums
