"""Premium (plan 3): storage sizes, upgrading a free album, the no-payment switch, member roles."""

from app.config import settings
from app.models import Album

GB = 1024**3


async def test_plans_and_storage_steps(env):
    c = await env.login("c@x.com")
    plans = (await env.client.get("/plans", headers=c)).json()
    assert plans["premium_available"] is True  # tests run with env=dev
    assert plans["storage_steps_gb"] == list(settings.premium_storage_steps_gb)

    album = await env.album(c, plan="premium")
    assert album["storage_limit_bytes"] == settings.premium_storage_steps_gb[0] * GB  # smallest by default
    album = await env.album(c, plan="premium", name="Big", storage_gb=25)
    assert album["storage_limit_bytes"] == 25 * GB
    r = await env.client.post("/albums", json={"name": "Odd", "plan": "premium", "storage_gb": 7}, headers=c)
    assert r.status_code == 400 and "Pick one of" in r.json()["detail"]


async def test_change_storage(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c, plan="premium", storage_gb=10))["id"]
    await env.invite_and_join(c, aid, a)

    r = await env.client.post(f"/albums/{aid}/storage", json={"storage_gb": 50}, headers=c)
    assert r.status_code == 200 and r.json()["storage_limit_bytes"] == 50 * GB
    # billing is the creator's: admins can't
    r = await env.client.post(f"/albums/{aid}/storage", json={"storage_gb": 100}, headers=a)
    assert r.status_code == 403

    # can't shrink below what the photos already use
    async with env.sessions() as s:
        album = await s.get(Album, aid)
        album.storage_used_bytes = 6 * GB
        await s.commit()
    r = await env.client.post(f"/albums/{aid}/storage", json={"storage_gb": 5}, headers=c)
    assert r.status_code == 409
    r = await env.client.post(f"/albums/{aid}/storage", json={"storage_gb": 10}, headers=c)
    assert r.status_code == 200

    free = (await env.album(c))["id"]
    r = await env.client.post(f"/albums/{free}/storage", json={"storage_gb": 10}, headers=c)
    assert r.status_code == 400


async def test_upgrade_free_album(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c))["id"]
    await env.invite_and_join(c, aid, a)
    r = await env.client.post(f"/albums/{aid}/upgrade", json={"storage_gb": 10}, headers=a)
    assert r.status_code == 403  # only the creator

    r = await env.client.post(f"/albums/{aid}/upgrade", json={"storage_gb": 10}, headers=c)
    up = r.json()
    assert r.status_code == 200 and up["plan"] == "premium" and up["storage_limit_bytes"] == 10 * GB
    assert up["paid_until"] and up["expires_at"] == up["paid_until"]
    assert up["queue_enabled"] is True  # stays on until the creator turns it off
    r = await env.client.post(f"/albums/{aid}/upgrade", json={"storage_gb": 10}, headers=c)
    assert r.status_code == 409

    # now it can have viewers, the queue can be turned off, and its creator can start another free album
    r = await env.client.post(f"/albums/{aid}/invites", json={"role": "viewer"}, headers=c)
    assert r.status_code == 201
    r = await env.client.patch(f"/albums/{aid}", json={"queue_enabled": False}, headers=c)
    assert r.json()["queue_enabled"] is False
    await env.album(c, name="Next free one")


async def test_premium_switched_off_without_payments(env, monkeypatch):
    c = await env.login("c@x.com")
    free = (await env.album(c))["id"]
    monkeypatch.setattr(settings, "env", "prod")
    monkeypatch.setattr(settings, "premium_without_payment", False)
    assert (await env.client.get("/plans", headers=c)).json()["premium_available"] is False
    r = await env.client.post("/albums", json={"name": "P", "plan": "premium"}, headers=c)
    assert r.status_code == 402
    r = await env.client.post(f"/albums/{free}/upgrade", json={"storage_gb": 5}, headers=c)
    assert r.status_code == 402

    monkeypatch.setattr(settings, "premium_without_payment", True)  # e.g. for the closed test
    r = await env.client.post(f"/albums/{free}/upgrade", json={"storage_gb": 5}, headers=c)
    assert r.status_code == 200


async def test_ad_free_switch(env):
    c, a = await env.login("c@x.com"), await env.login("a@x.com")
    aid = (await env.album(c, plan="premium"))["id"]
    await env.invite_and_join(c, aid, a)
    r = await env.client.patch(f"/albums/{aid}", json={"ad_free": True}, headers=a)
    assert r.status_code == 403
    r = await env.client.patch(f"/albums/{aid}", json={"ad_free": True}, headers=c)
    assert r.json()["ad_free"] is True
    free = (await env.album(c))["id"]
    r = await env.client.patch(f"/albums/{free}", json={"ad_free": True}, headers=c)
    assert r.status_code == 400


async def test_change_member_role(env):
    c, a, v = await env.login("c@x.com"), await env.login("a@x.com"), await env.login("v@x.com")
    aid = (await env.album(c, plan="premium"))["id"]
    await env.invite_and_join(c, aid, a)
    await env.invite_and_join(c, aid, v, role="viewer")
    me = lambda h: env.client.get("/me", headers=h)
    a_id, v_id, c_id = [(await me(h)).json()["id"] for h in (a, v, c)]

    r = await env.client.patch(f"/albums/{aid}/members/{v_id}", json={"role": "admin"}, headers=a)
    assert r.status_code == 403  # only the creator picks admins
    r = await env.client.patch(f"/albums/{aid}/members/{v_id}", json={"role": "admin"}, headers=c)
    assert r.status_code == 200 and r.json()["role"] == "admin"
    r = await env.client.patch(f"/albums/{aid}/members/{a_id}", json={"role": "viewer"}, headers=c)
    assert r.json()["role"] == "viewer"
    r = await env.client.patch(f"/albums/{aid}/members/{c_id}", json={"role": "admin"}, headers=c)
    assert r.status_code == 400

    free = (await env.album(c))["id"]
    await env.invite_and_join(c, free, a)
    r = await env.client.patch(f"/albums/{free}/members/{a_id}", json={"role": "viewer"}, headers=c)
    assert r.status_code == 400
