"""Grid thumbnails, reporting photos/people, and the moderation actions behind scripts/moderate.py."""

import hashlib

from app import moderation
from app.config import settings
from app.models import Photo, Report
from app.storage import get_storage, thumb_key


async def _upload_with_thumb(env, headers, aid, data: bytes, thumb: bytes | None, **meta):
    body = {"content_type": "image/jpeg", "size_bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "width": 400, "height": 300, **meta}
    if thumb is not None:
        body["thumb_size_bytes"] = len(thumb)
    r = await env.client.post(f"/albums/{aid}/photos", json=body, headers=headers)
    assert r.status_code == 201, r.text
    t = r.json()
    await env.client.put(t["upload_url"], content=data, headers=t["upload_headers"])
    if thumb is not None:
        assert t["thumb_upload_url"]
        r = await env.client.put(t["thumb_upload_url"], content=thumb, headers={"Content-Type": "image/jpeg"})
        assert r.status_code == 200, r.text
    else:
        assert t["thumb_upload_url"] is None
    r = await env.client.post(f"/albums/{aid}/photos/{t['photo']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_thumbnails(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    with_thumb = await _upload_with_thumb(env, c, aid, b"big original bytes", b"small")
    without = await _upload_with_thumb(env, c, aid, b"older style upload", None)
    assert with_thumb["thumb_url"] and "/thumbs/" in with_thumb["thumb_url"]
    assert without["thumb_url"] is None  # the grid falls back to the original

    # album covers/collages use the thumbnail when there is one
    album = (await env.client.get(f"/albums/{aid}", headers=c)).json()
    assert any("/thumbs/" in u for u in album["preview_urls"])

    # deleting the photo deletes its thumbnail too
    key = thumb_key(aid, with_thumb["id"])
    assert await get_storage().head(key) == len(b"small")
    await env.client.delete(f"/albums/{aid}/photos/{with_thumb['id']}", headers=c)
    assert await get_storage().head(key) is None


async def test_thumbnail_too_large_is_refused(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    body = {"content_type": "image/jpeg", "size_bytes": 10, "sha256": "b" * 64, "width": 1, "height": 1,
            "thumb_size_bytes": settings.max_thumb_bytes + 1}
    r = await env.client.post(f"/albums/{aid}/photos", json=body, headers=c)
    assert r.status_code == 413


async def test_report_photo_and_person(env, monkeypatch):
    monkeypatch.setattr(settings, "reports_email", "reports@mosaic.test")
    c, a, v = await env.login("c@x.com"), await env.login("a@x.com"), await env.login("v@x.com")
    aid = (await env.album(c, plan="premium"))["id"]
    await env.invite_and_join(c, aid, a)
    await env.invite_and_join(c, aid, v, role="viewer")
    photo = await env.upload(a, aid, b"bad photo", title="Bad one")
    a_id = (await env.client.get("/me", headers=a)).json()["id"]
    v_id = (await env.client.get("/me", headers=v)).json()["id"]
    env.mailer.outbox.clear()

    # a viewer reports a photo: stored, and emailed with a link to the photo
    r = await env.client.post(f"/albums/{aid}/reports", json={"photo_id": photo["id"], "reason": "sexual", "note": " explicit "}, headers=v)
    assert r.status_code == 201, r.text
    mail = env.mailer.outbox[-1]
    assert mail.to == "reports@mosaic.test" and "Nudity or sexual content" in mail.subject
    assert "a@x.com" in mail.body and "v@x.com" in mail.body and "Bad one" in mail.body
    assert f"delete-photo {photo['id']}" in mail.body and "ban a@x.com" in mail.body
    async with env.sessions() as s:
        rep = await s.get(Report, r.json()["id"])
        assert rep.reported_user_id == a_id and rep.note == "explicit" and rep.status == "open"

    # report a person
    r = await env.client.post(f"/albums/{aid}/reports", json={"user_id": a_id, "reason": "harassment"}, headers=c)
    assert r.status_code == 201

    # rules
    bad = [
        ({"reason": "spam"}, 400),  # neither photo nor person
        ({"photo_id": photo["id"], "user_id": a_id, "reason": "spam"}, 400),  # both
        ({"user_id": v_id, "reason": "spam"}, 400),  # yourself (as v)
        ({"photo_id": "nope", "reason": "spam"}, 404),
        ({"user_id": "nope", "reason": "spam"}, 404),
        ({"photo_id": photo["id"], "reason": "not-a-reason"}, 422),
    ]
    for body, code in bad:
        r = await env.client.post(f"/albums/{aid}/reports", json=body, headers=v)
        assert r.status_code == code, (body, r.text)
    # outsiders can't report into an album they're not in
    outsider = await env.login("o@x.com")
    r = await env.client.post(f"/albums/{aid}/reports", json={"photo_id": photo["id"], "reason": "spam"}, headers=outsider)
    assert r.status_code == 404


async def test_report_rate_limit(env, monkeypatch):
    monkeypatch.setattr(settings, "max_reports_per_day", 2)
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a)
    photo = await env.upload(c, aid, b"p")
    for _ in range(2):
        assert (await env.client.post(f"/albums/{aid}/reports", json={"photo_id": photo["id"], "reason": "spam"}, headers=a)).status_code == 201
    r = await env.client.post(f"/albums/{aid}/reports", json={"photo_id": photo["id"], "reason": "spam"}, headers=a)
    assert r.status_code == 429


async def test_moderation_actions(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a)
    photo = await env.upload(a, aid, b"to remove", tags=["oops"])
    rid = (await env.client.post(f"/albums/{aid}/reports", json={"photo_id": photo["id"], "reason": "illegal"}, headers=c)).json()["id"]

    async with env.sessions() as s:
        assert [r.id for r in await moderation.list_reports(s)] == [rid]
        assert await moderation.remove_photo(s, photo["id"])
        assert await s.get(Photo, photo["id"]) is None
        assert await moderation.set_banned(s, "A@x.com", True)
        assert await moderation.close_report(s, rid)
        assert await moderation.list_reports(s) == []
        assert not await moderation.set_banned(s, "nobody@x.com", True)

    # the photo's tag is gone too
    assert (await env.client.get(f"/albums/{aid}/tags", headers=c)).json() == []
    # banned: existing sessions stop working, and no new sign-in codes
    r = await env.client.get("/me", headers=a)
    assert r.status_code == 403 and "suspended" in r.json()["detail"]
    r = await env.client.post("/auth/otp/request", json={"email": "a@x.com"})
    assert r.status_code == 403

    async with env.sessions() as s:
        assert await moderation.set_banned(s, "a@x.com", False)
    assert (await env.client.get("/me", headers=a)).status_code == 200
