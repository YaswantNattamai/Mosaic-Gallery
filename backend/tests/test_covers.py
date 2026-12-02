"""Album covers (a chosen photo or an uploaded image) and removing a tag from a whole album."""

from app.models import Album
from app.storage import get_storage


async def _upload_cover(env, headers, aid, data=b"cover-bytes", ctype="image/jpeg"):
    r = await env.client.post(f"/albums/{aid}/cover/upload", json={"content_type": ctype, "size_bytes": len(data)}, headers=headers)
    assert r.status_code == 200, r.text
    t = r.json()
    r = await env.client.put(t["upload_url"], content=data, headers=t["upload_headers"])
    assert r.status_code == 200, r.text
    return t["token"]


async def test_cover_from_photo_and_upload(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c, plan="premium"))["id"]
    p1 = await env.upload(c, aid, b"one")
    p2 = await env.upload(c, aid, b"two")
    album = (await env.client.get(f"/albums/{aid}", headers=c)).json()
    assert album["cover_kind"] == "auto" and len(album["preview_urls"]) == 2  # collage of the newest photos

    # a photo from the album
    r = await env.client.put(f"/albums/{aid}/cover", json={"photo_id": p1["id"]}, headers=c)
    assert r.status_code == 200 and r.json()["cover_kind"] == "photo" and r.json()["cover_photo_id"] == p1["id"]
    assert len(r.json()["preview_urls"]) == 1  # shown on its own, not as a collage
    listed = (await env.client.get("/albums", headers=c)).json()
    assert listed[0]["cover_kind"] == "photo"

    # an uploaded image replaces it
    token = await _upload_cover(env, c, aid)
    r = await env.client.put(f"/albums/{aid}/cover", json={"upload_token": token}, headers=c)
    assert r.json()["cover_kind"] == "image"
    async with env.sessions() as s:
        key = (await s.get(Album, aid)).cover_key
    assert await get_storage().head(key) == len(b"cover-bytes")

    # a second upload deletes the first image
    token2 = await _upload_cover(env, c, aid, b"newer-cover")
    await env.client.put(f"/albums/{aid}/cover", json={"upload_token": token2}, headers=c)
    assert await get_storage().head(key) is None

    # back to automatic, and the image is deleted
    async with env.sessions() as s:
        key2 = (await s.get(Album, aid)).cover_key
    r = await env.client.delete(f"/albums/{aid}/cover", headers=c)
    assert r.json()["cover_kind"] == "auto" and await get_storage().head(key2) is None

    # a deleted cover photo falls back to automatic
    await env.client.put(f"/albums/{aid}/cover", json={"photo_id": p2["id"]}, headers=c)
    await env.client.delete(f"/albums/{aid}/photos/{p2['id']}", headers=c)
    assert (await env.client.get(f"/albums/{aid}", headers=c)).json()["cover_kind"] == "auto"

    # viewers can't change it
    await env.invite_and_join(c, aid, a, role="viewer")
    r = await env.client.put(f"/albums/{aid}/cover", json={"photo_id": p1["id"]}, headers=a)
    assert r.status_code == 403


async def test_cover_rules(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    other = (await env.album(c, plan="premium", name="Other"))["id"]
    foreign = await env.upload(c, other, b"elsewhere")
    r = await env.client.put(f"/albums/{aid}/cover", json={"photo_id": foreign["id"]}, headers=c)
    assert r.status_code == 404  # photo from another album
    r = await env.client.put(f"/albums/{aid}/cover", json={"upload_token": "x" * 43}, headers=c)
    assert r.status_code == 400  # nothing uploaded with that token
    r = await env.client.post(f"/albums/{aid}/cover/upload", json={"content_type": "application/pdf", "size_bytes": 10}, headers=c)
    assert r.status_code == 415
    r = await env.client.post(f"/albums/{aid}/cover/upload", json={"content_type": "image/png", "size_bytes": 50 * 1024 * 1024}, headers=c)
    assert r.status_code == 413
    r = await env.client.put(f"/albums/{aid}/cover", json={}, headers=c)
    assert r.status_code == 400


async def test_deleting_album_deletes_cover_image(env):
    c = await env.login("c@x.com")
    aid = (await env.album(c))["id"]
    token = await _upload_cover(env, c, aid)
    await env.client.put(f"/albums/{aid}/cover", json={"upload_token": token}, headers=c)
    async with env.sessions() as s:
        key = (await s.get(Album, aid)).cover_key
    await env.client.delete(f"/albums/{aid}", headers=c)
    assert await get_storage().head(key) is None


async def test_remove_tag_from_album(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c, plan="premium"))["id"]
    p1 = await env.upload(c, aid, b"1", tags=["blurry", "goa"])
    p2 = await env.upload(c, aid, b"2", tags=["Blurry"])
    await env.invite_and_join(c, aid, a, role="viewer")
    r = await env.client.delete(f"/albums/{aid}/tags/blurry", headers=a)
    assert r.status_code == 403
    r = await env.client.delete(f"/albums/{aid}/tags/BLURRY", headers=c)  # normalized like every tag
    assert r.status_code == 204
    for p, tags in ((p1, ["goa"]), (p2, [])):
        assert (await env.client.get(f"/albums/{aid}/photos/{p['id']}", headers=c)).json()["tags"] == tags
    assert (await env.client.delete(f"/albums/{aid}/tags/blurry", headers=c)).status_code == 404
