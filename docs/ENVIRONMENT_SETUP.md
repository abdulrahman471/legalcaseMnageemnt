# Environment Variables & Local Setup — LEXFLOW

## 1. Security Rules for Configuration

- **Never commit `.env` files** (excluded via `.gitignore`).
- **Never hardcode secrets or fake live credentials** in code or documentation.
- **Core features must run locally** (PostgreSQL + local disk storage) **without** optional third-party API keys (SMTP, Microsoft, Slack, Twilio, Payment gateways, Sentry).
- Backend must validate required environment variables at startup using Zod and fail fast with clear messages when required core config is missing.

---

## 2. Complete Environment Variable Inventory

### Core Application & Database

| Variable | Required? | Feature | Where to Obtain / Value | Local Dev Alternative | Runs Without It? |
| --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | Required | Runtime mode | `development` / `test` / `production` | `development` | Defaults to `development` |
| `APP_PORT` | Required | Backend HTTP server | Port number (e.g. `5000`) | `5000` | Defaults to `5000` |
| `APP_URL` | Required | Frontend URL for CORS/links | Local or deployed URL | `http://localhost:5173` | No (needed for CORS) |
| `API_URL` | Required (Frontend) | Frontend API base URL | `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` | No |
| `DATABASE_URL` | **Required** | PostgreSQL + Prisma ORM | Local Docker Postgres or hosted Postgres | `postgresql://lexflow:lexflow@localhost:5432/lexflow_db` | **No** |
| `JWT_ACCESS_SECRET` | **Required** | Access token signing | Random 32+ byte hex/base64 string | `openssl rand -hex 32` | **No** |
| `JWT_REFRESH_SECRET` | **Required** | Refresh token signing | Random 32+ byte hex/base64 string | `openssl rand -hex 32` | **No** |
| `JWT_ACCESS_EXPIRES_IN` | Optional | Token TTL | Duration string | `15m` | Yes (default `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | Optional | Refresh TTL | Duration string | `7d` | Yes (default `7d`) |
| `BCRYPT_SALT_ROUNDS` | Optional | Password hashing cost | Integer `10`–`14` | `12` | Yes (default `12`) |

### Supporting Infrastructure (Redis & Document Storage)

| Variable | Required? | Feature | Where to Obtain / Value | Local Dev Alternative | Runs Without It? |
| --- | --- | --- | --- | --- | --- |
| `REDIS_URL` | Optional (Core) / Required (Phase 10+) | BullMQ queues, scheduled reminders, exports | Local Docker Redis or managed Redis | `redis://localhost:6379` | Yes (core CRUD runs; background jobs disabled) |
| `STORAGE_PROVIDER` | Required | Document storage backend | `local` or `s3` | `local` | Defaults to `local` |
| `STORAGE_LOCAL_DIR` | Required if `local` | Local private document vault | Relative/absolute non-public folder | `./uploads` | Defaults to `./uploads` |
| `OBJECT_STORAGE_ENDPOINT` | Optional | S3 / MinIO / R2 storage | Cloud provider or local MinIO | Local `minio` Docker or `STORAGE_PROVIDER=local` | Yes |
| `OBJECT_STORAGE_BUCKET` | Optional | Document bucket name | Storage provider console | Local disk storage | Yes |
| `OBJECT_STORAGE_ACCESS_KEY` | Optional | Object storage auth | Storage provider IAM | Local disk storage | Yes |
| `OBJECT_STORAGE_SECRET_KEY` | Optional | Object storage auth | Storage provider IAM | Local disk storage | Yes |

### Optional Integrations & Observability (Module K / N / P)

| Variable | Required? | Feature | Where to Obtain / Value | Local Dev Alternative | Runs Without It? |
| --- | --- | --- | --- | --- | --- |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | Optional | Transactional email & hearing reminders | SMTP provider (SES, Postmark, SendGrid, Mailgun) | Mailpit / Ethereal / Console logger | **Yes** |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` | Optional | Microsoft Graph & SharePoint adapter | Azure App Registration | Disabled adapter / mock in tests | **Yes** |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` | Optional | Slack notifications & intake alerts | Slack App Dashboard | Disabled adapter | **Yes** |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Optional | SMS/Call alerts & Twilio adapter | Twilio Console | Disabled adapter | **Yes** |
| `PAYMENT_PROVIDER_SECRET` | Optional | Online payment gateway webhook/checkout | Razorpay / Stripe Dashboard | Manual payment recording in Billing | **Yes** |
| `SENTRY_DSN` | Optional | Error monitoring | Sentry Project Settings | Structured Pino/Winston console logs | **Yes** |

---

## 3. Local Development Prerequisites

- **Installed**: Node.js `v24.11.1`, npm `11.6.2`, pnpm `11.1.1`, Docker `28.1.1`, Git `2.55.0`.
- **Needed in Phase 4+**: `infra/docker-compose.yml` running PostgreSQL 17 and Redis 7 containers (since `psql` and `redis-server` are not installed natively on the host).
