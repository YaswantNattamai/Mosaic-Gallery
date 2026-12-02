"""Act on reports of photos and people (Google Play user-generated content rules).

Reports are emailed to MOSAIC_REPORTS_EMAIL. From the backend folder:

    python -m scripts.moderate list                 # open reports (add --all for closed ones too)
    python -m scripts.moderate show <report-id>
    python -m scripts.moderate delete-photo <photo-id>
    python -m scripts.moderate ban <email>          # they can't sign in or use the app any more
    python -m scripts.moderate unban <email>
    python -m scripts.moderate close <report-id>    # mark a report as handled

Uses the same settings as the server (MOSAIC_DATABASE_URL, storage), so run it where those are set.
"""

import argparse
import asyncio

from app import moderation
from app.db import SessionLocal
from app.models import Album, Photo, Report, User
from app.schemas import REPORT_REASONS


async def _describe(s, r: Report) -> str:
    reporter = await s.get(User, r.reporter_id)
    about = await s.get(User, r.reported_user_id) if r.reported_user_id else None
    album = await s.get(Album, r.album_id)
    photo = await s.get(Photo, r.photo_id) if r.photo_id else None
    what = f'photo "{photo.title or "Untitled"}" ({photo.id})' if photo else ("photo (already deleted)" if r.photo_id else "person")
    return (
        f"{r.id}  [{r.status}]  {r.created_at:%Y-%m-%d %H:%M} UTC  {REPORT_REASONS.get(r.reason, r.reason)}\n"
        f"   {what} in \"{album.name if album else '(deleted album)'}\"\n"
        f"   by {reporter.email if reporter else '?'} about {about.email if about else '(deleted account)'}"
        f"{'  [banned]' if about and about.banned_at else ''}\n"
        f"   note: {r.note or '(none)'}"
    )


async def main() -> None:
    p = argparse.ArgumentParser(description="Act on reports")
    sub = p.add_subparsers(dest="cmd", required=True)
    ls = sub.add_parser("list"); ls.add_argument("--all", action="store_true")
    for name in ("show", "close"):
        sub.add_parser(name).add_argument("report_id")
    sub.add_parser("delete-photo").add_argument("photo_id")
    for name in ("ban", "unban"):
        sub.add_parser(name).add_argument("email")
    a = p.parse_args()

    async with SessionLocal() as s:
        if a.cmd == "list":
            reports = await moderation.list_reports(s, None if a.all else "open")
            print("\n\n".join([await _describe(s, r) for r in reports]) or "No reports.")
        elif a.cmd == "show":
            r = await s.get(Report, a.report_id)
            print(await _describe(s, r) if r else "No such report.")
        elif a.cmd == "close":
            print("Closed." if await moderation.close_report(s, a.report_id) else "No such report.")
        elif a.cmd == "delete-photo":
            print("Photo deleted." if await moderation.remove_photo(s, a.photo_id) else "No such photo.")
        elif a.cmd in ("ban", "unban"):
            ok = await moderation.set_banned(s, a.email, a.cmd == "ban")
            print((f"{a.email} {'banned' if a.cmd == 'ban' else 'unbanned'}.") if ok else "No account with that email.")


if __name__ == "__main__":
    asyncio.run(main())
