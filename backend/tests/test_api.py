from app.config import settings


async def test_otp_login_and_wrong_code(env):
    await env.client.post("/auth/otp/request", json={"email": "A@Example.com"})
    r = await env.client.post("/auth/otp/verify", json={"email": "a@example.com", "code": "000000"})
    # A 1-in-a-million chance the random code is 000000; good enough.
    assert r.status_code == 400
    headers = await env.login("a@example.com")
    r = await env.client.get("/me", headers=headers)
    assert r.json()["email"] == "a@example.com"


async def test_requires_auth(env):
    assert (await env.client.get("/albums")).status_code == 401


async def test_one_free_album_per_person(env):
    a = await env.login("a@x.com")
    album = await env.album(a)
    assert album["plan"] == "free" and album["queue_enabled"] and album["role"] == "creator"
    assert album["storage_limit_bytes"] == 500 * 1024 * 1024
    r = await env.client.post("/albums", json={"name": "Second", "plan": "free"}, headers=a)
    assert r.status_code == 409


async def test_free_album_creator_can_be_admin_elsewhere(env):
    a, b = await env.login("a@x.com"), await env.login("b@x.com")
    album_a = await env.album(a)
    await env.album(b)
    await env.invite_and_join(a, album_a["id"], b)
    r = await env.client.get("/albums", headers=b)
    assert {(x["name"], x["role"]) for x in r.json()} == {("Trip", "creator"), ("Trip", "admin")}


async def test_free_album_rules(env):
    a = await env.login("a@x.com")
    album = await env.album(a)
    aid = album["id"]
    # no viewers on free albums
    r = await env.client.post(f"/albums/{aid}/invites", json={"role": "viewer"}, headers=a)
    assert r.status_code == 400
    # queue cannot be turned off
    r = await env.client.patch(f"/albums/{aid}", json={"queue_enabled": False}, headers=a)
    assert r.status_code == 400
    # max 5 members
    for i in range(4):
        await env.invite_and_join(a, aid, await env.login(f"m{i}@x.com"))
    r = await env.client.post(f"/albums/{aid}/invites", json={"role": "admin"}, headers=a)
    sixth = await env.login("sixth@x.com")
    r = await env.client.post(f"/invites/{r.json()['token']}/join", json={}, headers=sixth)
    assert r.status_code == 409


async def test_non_members_get_404(env):
    a, b = await env.login("a@x.com"), await env.login("b@x.com")
    album = await env.album(a)
    assert (await env.client.get(f"/albums/{album['id']}", headers=b)).status_code == 404


async def test_folder_depth_limit(env):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    parent = None
    for level in range(1, 4):
        r = await env.client.post(f"/albums/{aid}/folders", json={"name": f"L{level}", "parent_id": parent}, headers=a)
        assert r.status_code == 201 and r.json()["depth"] == level
        parent = r.json()["id"]
    r = await env.client.post(f"/albums/{aid}/folders", json={"name": "L4", "parent_id": parent}, headers=a)
    assert r.status_code == 400
    r = await env.client.post(f"/albums/{aid}/folders", json={"name": "L1"}, headers=a)
    assert r.status_code == 409  # duplicate sibling name


async def test_delete_folder_moves_photos_up(env):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    top = (await env.client.post(f"/albums/{aid}/folders", json={"name": "Day 1"}, headers=a)).json()
    sub = (await env.client.post(f"/albums/{aid}/folders", json={"name": "Beach", "parent_id": top["id"]}, headers=a)).json()
    photo = await env.upload(a, aid, b"img-in-sub", folder_id=sub["id"])
    r = await env.client.delete(f"/albums/{aid}/folders/{top['id']}", headers=a)
    assert r.status_code == 204
    r = await env.client.get(f"/albums/{aid}/photos/{photo['id']}", headers=a)
    assert r.json()["folder_id"] is None
    assert (await env.client.get(f"/albums/{aid}/folders", headers=a)).json() == []


async def test_upload_queue_flow(env):
    creator, admin1, admin2 = [await env.login(e) for e in ("c@x.com", "a1@x.com", "a2@x.com")]
    aid = (await env.album(creator))["id"]
    await env.invite_and_join(creator, aid, admin1)
    await env.invite_and_join(creator, aid, admin2)

    # creator's own uploads skip the queue
    p1 = await env.upload(creator, aid, b"creator-photo", title="Sunset", tags=["Beach"])
    assert p1["status"] == "approved" and p1["tags"] == ["beach"]

    # admin uploads go to the queue and are hidden from the gallery
    p2 = await env.upload(admin1, aid, b"admin-photo", title="Dinner")
    assert p2["status"] == "pending"
    gallery = (await env.client.get(f"/albums/{aid}/photos", headers=creator)).json()
    assert [p["id"] for p in gallery["items"]] == [p1["id"]]
    queue = (await env.client.get(f"/albums/{aid}/queue", headers=admin2)).json()
    assert [p["id"] for p in queue] == [p2["id"]]

    # you can't approve your own upload; someone else can
    r = await env.client.post(f"/albums/{aid}/photos/{p2['id']}/approve", headers=admin1)
    assert r.status_code == 403
    r = await env.client.post(f"/albums/{aid}/photos/{p2['id']}/approve", headers=admin2)
    assert r.status_code == 200 and r.json()["status"] == "approved"

    # rejecting frees storage
    p3 = await env.upload(admin1, aid, b"blurry")
    used_before = (await env.client.get(f"/albums/{aid}", headers=creator)).json()["storage_used_bytes"]
    r = await env.client.post(f"/albums/{aid}/photos/{p3['id']}/reject", headers=creator)
    assert r.status_code == 204
    used_after = (await env.client.get(f"/albums/{aid}", headers=creator)).json()["storage_used_bytes"]
    assert used_before - used_after == len(b"blurry")


async def test_premium_viewer_cannot_edit_or_see_pending(env):
    c, v = await env.login("c@x.com"), await env.login("v@x.com")
    aid = (await env.album(c, plan="premium", queue_enabled=False))["id"]
    await env.invite_and_join(c, aid, v, role="viewer")
    p = await env.upload(c, aid, b"pic")
    assert (await env.client.get(f"/albums/{aid}/photos", headers=v)).json()["total"] == 1
    r = await env.client.patch(f"/albums/{aid}/photos/{p['id']}", json={"title": "x"}, headers=v)
    assert r.status_code == 403
    r = await env.client.post(f"/albums/{aid}/photos", json={}, headers=v)
    assert r.status_code in (403, 422)


async def test_duplicate_and_size_limits(env, monkeypatch):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    await env.upload(a, aid, b"same-bytes")
    import hashlib

    dup = {"content_type": "image/jpeg", "size_bytes": 10, "sha256": hashlib.sha256(b"same-bytes").hexdigest(),
           "width": 1, "height": 1}
    r = await env.client.post(f"/albums/{aid}/photos", json=dup, headers=a)
    assert r.status_code == 409

    too_big = {**dup, "sha256": "0" * 64, "size_bytes": settings.max_photo_bytes + 1}
    assert (await env.client.post(f"/albums/{aid}/photos", json=too_big, headers=a)).status_code == 413

    monkeypatch.setattr(settings, "max_photo_bytes", 10**12)
    full = {**dup, "sha256": "1" * 64, "size_bytes": settings.free_album_limit_bytes}
    assert (await env.client.post(f"/albums/{aid}/photos", json=full, headers=a)).status_code == 413

    video = {**dup, "sha256": "2" * 64, "content_type": "video/mp4"}
    assert (await env.client.post(f"/albums/{aid}/photos", json=video, headers=a)).status_code == 415


async def test_search_filter_sort(env):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    await env.upload(a, aid, b"1", title="Sunset at Baga", tags=["beach", "rahul"], taken_at="2026-11-01T10:00:00Z")
    await env.upload(a, aid, b"2", title="Fort", tags=["history", "rahul"], taken_at="2026-11-03T10:00:00Z")
    await env.upload(a, aid, b"3", title="Anjuna beach", tags=["Beach"], taken_at="2026-11-02T10:00:00Z")

    async def titles(**params):
        r = await env.client.get(f"/albums/{aid}/photos", params=params, headers=a)
        assert r.status_code == 200, r.text
        return [p["title"] for p in r.json()["items"]]

    assert await titles() == ["Fort", "Anjuna beach", "Sunset at Baga"]  # newest taken first
    assert await titles(sort="title") == ["Anjuna beach", "Fort", "Sunset at Baga"]
    assert await titles(q="beach") == ["Anjuna beach", "Sunset at Baga"]  # title OR tag
    assert await titles(q="RAHUL") == ["Fort", "Sunset at Baga"]
    assert await titles(tags=["beach", "rahul"]) == ["Sunset at Baga"]
    assert sorted(await titles(tags=["history", "BEACH"], tag_mode="any")) == ["Anjuna beach", "Fort", "Sunset at Baga"]
    assert await titles(q="%") == []  # wildcards are escaped

    r = await env.client.get(f"/albums/{aid}/tags", params={"prefix": "ra"}, headers=a)
    assert r.json() == [{"name": "rahul", "count": 2}]


async def test_edit_and_merge_tags(env):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    p1 = await env.upload(a, aid, b"1", tags=["rahul k"])
    p2 = await env.upload(a, aid, b"2", tags=["rahul", "rahul k"])

    r = await env.client.post(f"/albums/{aid}/tags/merge", json={"source": "Rahul-K", "target": "rahul"}, headers=a)
    assert r.json() == {"name": "rahul", "count": 2}
    for p in (p1, p2):
        tags = (await env.client.get(f"/albums/{aid}/photos/{p['id']}", headers=a)).json()["tags"]
        assert tags == ["rahul"]

    r = await env.client.patch(f"/albums/{aid}/photos/{p1['id']}", json={"tags": ["Goa"], "title": " New "}, headers=a)
    assert r.json()["tags"] == ["goa"] and r.json()["title"] == "New"


async def test_bulk_tags(env):
    a, b = await env.login("a@x.com"), await env.login("b@x.com")
    aid = (await env.album(a))["id"]
    p1 = await env.upload(a, aid, b"1", tags=["beach", "old"])
    p2 = await env.upload(a, aid, b"2", tags=["old"])
    p3 = await env.upload(a, aid, b"3")
    ids = [p1["id"], p2["id"]]

    r = await env.client.post(f"/albums/{aid}/photos/bulk-tags", json={"photo_ids": ids, "add": ["Goa", "beach"], "remove": ["OLD"]}, headers=a)
    assert r.status_code == 200 and r.json() == {"updated": 2}
    get = lambda p: env.client.get(f"/albums/{aid}/photos/{p['id']}", headers=a)
    assert (await get(p1)).json()["tags"] == ["beach", "goa"]
    assert (await get(p2)).json()["tags"] == ["beach", "goa"]
    assert (await get(p3)).json()["tags"] == []
    # "old" is no longer used anywhere, so it disappears from the album's tag list
    names = [t["name"] for t in (await env.client.get(f"/albums/{aid}/tags", headers=a)).json()]
    assert names == ["beach", "goa"]

    # nothing to change -> nothing updated
    r = await env.client.post(f"/albums/{aid}/photos/bulk-tags", json={"photo_ids": ids, "add": ["goa"]}, headers=a)
    assert r.json() == {"updated": 0}
    # a photo from another album (or a bad id) -> all or nothing
    r = await env.client.post(f"/albums/{aid}/photos/bulk-tags", json={"photo_ids": [*ids, "nope"], "add": ["x"]}, headers=a)
    assert r.status_code == 404
    assert (await get(p1)).json()["tags"] == ["beach", "goa"]
    # non-members can't
    r = await env.client.post(f"/albums/{aid}/photos/bulk-tags", json={"photo_ids": ids, "add": ["x"]}, headers=b)
    assert r.status_code == 404


async def test_invite_password_and_rate_limit(env):
    a, b = await env.login("a@x.com"), await env.login("b@x.com")
    aid = (await env.album(a))["id"]
    r = await env.client.post(f"/albums/{aid}/invites", json={"role": "admin", "password": "secret1"}, headers=a)
    invite = r.json()
    assert invite["has_password"] and invite["url"].endswith(invite["token"])
    preview = (await env.client.get(f"/invites/{invite['token']}", headers=b)).json()
    assert preview["needs_password"] is True

    for _ in range(settings.invite_max_password_attempts):
        r = await env.client.post(f"/invites/{invite['token']}/join", json={"password": "nope"}, headers=b)
        assert r.status_code == 403
    r = await env.client.post(f"/invites/{invite['token']}/join", json={"password": "secret1"}, headers=b)
    assert r.status_code == 429


async def test_revoked_invite(env):
    a, b = await env.login("a@x.com"), await env.login("b@x.com")
    aid = (await env.album(a))["id"]
    invite = (await env.client.post(f"/albums/{aid}/invites", json={"role": "admin"}, headers=a)).json()
    await env.client.delete(f"/albums/{aid}/invites/{invite['id']}", headers=a)
    r = await env.client.post(f"/invites/{invite['token']}/join", json={}, headers=b)
    assert r.status_code == 404


async def test_only_creator_removes_admins_and_deletes_album(env):
    c, a1, a2 = await env.login("c@x.com"), await env.login("a1@x.com"), await env.login("a2@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a1)
    await env.invite_and_join(c, aid, a2)
    a2_id = (await env.client.get("/me", headers=a2)).json()["id"]

    assert (await env.client.delete(f"/albums/{aid}/members/{a2_id}", headers=a1)).status_code == 403
    assert (await env.client.delete(f"/albums/{aid}", headers=a1)).status_code == 403
    assert (await env.client.delete(f"/albums/{aid}/members/{a2_id}", headers=c)).status_code == 204
    assert (await env.client.delete(f"/albums/{aid}", headers=c)).status_code == 204
    assert (await env.client.get(f"/albums/{aid}", headers=c)).status_code == 404


async def test_photo_url_serves_file(env):
    a = await env.login("a@x.com")
    aid = (await env.album(a))["id"]
    p = await env.upload(a, aid, b"real-bytes")
    r = await env.client.get(p["url"])
    assert r.status_code == 200 and r.content == b"real-bytes"


async def test_delete_account(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    own = (await env.album(c))["id"]
    other = (await env.album(a, name="A's album"))["id"]
    await env.invite_and_join(a, other, c)
    p_own = await env.upload(c, own, b"in-own-album")
    p_other = await env.upload(c, other, b"in-other-album")

    assert (await env.client.delete("/me", headers=c)).status_code == 204
    assert (await env.client.get("/me", headers=c)).status_code == 401
    assert (await env.client.get(f"/albums/{own}", headers=a)).status_code == 404
    # their photo in someone else's album stays, with no uploader
    r = await env.client.get(f"/albums/{other}/photos/{p_other['id']}", headers=a)
    assert r.status_code == 200 and r.json()["uploader_id"] is None
    members = (await env.client.get(f"/albums/{other}/members", headers=a)).json()
    assert [m["user"]["email"] for m in members] == ["a@x.com"]
    # the deleted album's file is gone from storage
    assert (await env.client.get(p_own["url"])).status_code == 404


async def test_album_list_counts_and_cover(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a)
    await env.upload(c, aid, b"first")
    newest = await env.upload(c, aid, b"second")
    await env.upload(a, aid, b"pending-one")
    [album] = (await env.client.get("/albums", headers=c)).json()
    assert album["photo_count"] == 2 and album["pending_count"] == 1
    # the uploader doesn't see their own pending photo as something to review
    [as_admin] = [x for x in (await env.client.get("/albums", headers=a)).json() if x["id"] == aid]
    assert as_admin["pending_count"] == 0
    assert album["cover_url"].split("?")[0] == newest["url"].split("?")[0]
    assert [u.split("?")[0] for u in album["preview_urls"]] == [newest["url"].split("?")[0], album["preview_urls"][1].split("?")[0]]
    assert len(album["preview_urls"]) == 2  # only approved photos; the pending one is excluded
