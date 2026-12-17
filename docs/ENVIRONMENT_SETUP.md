# Environment Variables & Local Setup — LEXFLOW

See [API_CREDENTIAL_REGISTER.md](API_CREDENTIAL_REGISTER.md) for provider documentation URLs, rate limits, webhook rules, and failure handling.

---

## 1. Local Toolchain Audit (Verified)

- **Installed**: Node.js `v24.11.1`, npm `11.6.2`, pnpm `11.1.1`, Docker `28.1.1`, Git `2.55.0`.
- **Not Installed Natively**: `psql` (PostgreSQL CLI) and `redis-server`. Use the proposed Docker Compose stack in [infra/docker-compose.yml](../infra/docker-compose.yml).

---

## 2. Environment Variable Inventory

| Variable | Req / Opt | Feature | Source | Local Dev Alternative | Runs Without It? |
| --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | Required | App environment | `development`/`test`/`production` | `development` | Defaults to `development` |
| `APP_PORT` | Required | Backend Express port | Port (`5000`) | `5000` | Defaults to `5000` |
| `APP_URL`, `API_URL`, `VITE_API_BASE_URL` | Required | CORS & SPA API base | Local or deployed URLs | `http://localhost:5173` & `:5000/api/v1` | **No** |
| `DATABASE_URL` | **Required** | PostgreSQL + Prisma ORM | Postgres connection string | Docker `postgres:17` (`lexflow_db`) | **No** |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | **Required** | JWT signing | 32+ byte random hex | `openssl rand -hex 32` | **No** |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `BCRYPT_SALT_ROUNDS` | Optional | Auth tuning | Config values | `15m`, `7d`, `12` | Yes (defaults apply) |
| `REDIS_URL` | Optional (L1) / Req (L2) | BullMQ queues & cache | Redis connection string | Docker `redis:7` (`localhost:6379`) | Yes (core CRUD runs without it) |
| `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR` | Required | Private document vault | `local` or `s3` | `local` (`./uploads`) | Defaults to `local` |
| `OBJECT_STORAGE_*` | Optional | S3/MinIO document storage | Cloud S3 or Docker MinIO | `STORAGE_PROVIDER=local` | **Yes** |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | Optional | Email verification & reminders | SMTP provider | Docker **Mailpit** (`localhost:1025`/`8025`) | **Yes** |
| `MICROSOFT_*`, `SLACK_*`, `TWILIO_*`, `PAYMENT_*`, `SENTRY_DSN` | Optional | External integrations & monitoring | Provider consoles | Disabled adapters / mocks | **Yes** |
