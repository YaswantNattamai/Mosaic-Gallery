# Mosaic Gallery

Photo albums with three plans: offline (on device), free online, and premium online.

- Design: [design/prototype.html](design/prototype.html) (open it in a browser)

| Part | Stack | Status |
|---|---|---|
| `backend/` | FastAPI, SQLAlchemy (async), PostgreSQL, Alembic, Cloudflare R2, SMTP email | Core API done |
| `app/` | Expo SDK 58 (React Native + Expo Router) for Android and web | Sign-in, albums, gallery, viewer, upload, review queue, settings |

## Run it locally

**Backend**

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # macOS/Linux: .venv/bin/pip
.venv/Scripts/python -m scripts.seed_demo         # optional: demo album "Kyoto Trip"
.venv/Scripts/uvicorn app.main:app --reload
```

- API docs: http://localhost:8000/docs
- Uses SQLite and stores photos in `backend/.storage` by default, so no setup is needed.
- Email is console-only in dev, so sign-in codes are printed in the server log. Demo users: `creator@example.com`, `ananya@example.com`.
- To use Postgres: `docker compose up -d db`, then set `MOSAIC_DATABASE_URL` (see `backend/.env.example`).

**App**

```bash
cd app
npm install
npx expo start          # press w for web, or scan the QR code with a development build on Android
```

- The app talks to `http://localhost:8000` by default. Set `EXPO_PUBLIC_API_URL` to change it.
- An Android emulator reaches your computer at `http://10.0.2.2:8000`.

## Checks

```bash
cd backend && .venv/Scripts/python -m pytest      # add MOSAIC_TEST_DATABASE_URL=... to run on Postgres
cd app && npx tsc --noEmit && npx expo lint && npx expo-doctor
```

## Database migrations

```bash
cd backend
.venv/Scripts/alembic revision --autogenerate -m "describe the change"   # after changing app/models.py
.venv/Scripts/alembic upgrade head                                         # apply (run on every deploy)
```

## How uploads work
1. The app asks `POST /albums/{id}/photos` for a slot. The server checks:
   - the user's role
   - the file type
   - the 25 MB per-photo limit
   - duplicate photos (by SHA-256 hash)
   - the album's storage quota
2. The app uploads the file directly to storage (R2) using the signed URL it got back. Photo data never passes through the API server.
3. The app calls `.../complete`. The server checks the stored size, then puts the photo in the queue or approves it straight away.

## Background job
Run `python -m app.jobs` hourly. It handles:
- expiry warning emails
- deleting inactive free albums and expired premium albums
- deleting pending photos left unreviewed for 7 days
- cleaning up abandoned uploads
