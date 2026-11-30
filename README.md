# Mosaic Gallery

Photo albums with three plans: offline (on device), free online, and premium online.

| Part | Stack | Status |
|---|---|---|
| `backend/` | FastAPI, SQLAlchemy (async), PostgreSQL, Cloudflare R2 | Core API done |
| `app/` | Expo (React Native) for Android + web | Not started (waiting on the design reference) |

## Run the backend

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # macOS/Linux: .venv/bin/pip
.venv/Scripts/uvicorn app.main:app --reload
```

- API docs: http://localhost:8000/docs
- It uses SQLite and stores photos in `backend/.storage` by default, so no setup is needed.
- Sign-in codes are printed in the server log, because email is console-only in dev.
- To use Postgres: `docker compose up -d db`, then set `MOSAIC_DATABASE_URL` (see `backend/.env.example`).

## Tests

```bash
cd backend
.venv/Scripts/python -m pytest                    # SQLite
MOSAIC_TEST_DATABASE_URL=postgresql+asyncpg://mosaic:mosaic@localhost:55432/mosaic .venv/Scripts/python -m pytest
```

## How uploads work
1. The client asks `POST /albums/{id}/photos` for a slot. The server checks the user's role, the file type, the 25 MB per-photo limit, duplicate photos (by SHA-256 hash) and the album's storage quota.
2. The client uploads the file directly to storage (R2) using the signed URL it got back. The photo data never passes through the API server.
3. The client calls `.../complete`. The server checks the stored size, then puts the photo in the queue or approves it straight away.

## Background job
`python -m app.jobs`: run it hourly. It handles:
- expiry warning emails
- deleting inactive free albums and expired premium albums
- deleting pending photos left unreviewed for 7 days
- cleaning up abandoned uploads

## Next
- [ ] Alembic migrations (tables are currently auto-created on startup)
- [ ] Thumbnails generated on upload, for the masonry grid
- [ ] `.mosaic` zip export (streamed) and import
- [ ] Google sign-in, plus a real email provider
- [ ] Razorpay billing for premium (storage per GB, ad-free add-on)
- [ ] Expo app: auth, albums, masonry gallery, swipe viewer, upload queue, offline albums (Android)
