# Environment Variables & Local Development Setup — LEXFLOW

See [API_CREDENTIAL_REGISTER.md](API_CREDENTIAL_REGISTER.md) for external provider documentation, rate limits, and failure handling.

---

## 1. Local Toolchain & Workspace Strategy

- **Supported Node.js**: `Node.js >= 24` (Verified local: `v24.11.1`).
- **Package Manager**: `pnpm` workspaces (`pnpm 11.1.1` verified locally) managing `frontend/` and `backend/`.
- **Containers**: `Docker 28.1.1` via [infra/docker-compose.yml](../infra/docker-compose.yml) (since `psql` and `redis-server` are not installed natively on the host).

---

## 2. Planned Setup & Commands (Phase 4+ Execution Reference)

*(Do not run until Phase 4 development is authorized.)*

1. **Environment File**: Copy `.env.example` -> `.env` (never commit `.env` or real secrets; generate JWT secrets with `openssl rand -hex 32`).
2. **Start PostgreSQL (and optional tools)**:
   - Core R1: `docker compose -f infra/docker-compose.yml up -d postgres`
   - R2+ with Redis/Mailpit/MinIO: `docker compose -f infra/docker-compose.yml --profile optional-tools up -d`
3. **Install & Generate Prisma**:
   - `pnpm install` -> `pnpm --filter backend exec prisma generate` -> `pnpm --filter backend exec prisma migrate dev` -> `pnpm --filter backend exec prisma db seed`
4. **Run Dev Servers**:
   - Backend: `pnpm --filter backend dev` (`http://localhost:5000/api/v1/health`)
   - Frontend: `pnpm --filter frontend dev` (`http://localhost:5173`)
5. **Testing & Quality Commands**:
   - `pnpm -r typecheck` | `pnpm -r lint` | `pnpm --filter backend test` | `pnpm --filter frontend test` | `pnpm --filter frontend exec playwright test`
6. **Local Private Document Storage**:
   - `STORAGE_PROVIDER=local` and `STORAGE_LOCAL_DIR=./uploads` (gitignored, outside `frontend/public/`).

---

## 3. Environment Variable Summary

| Variable | Req / Opt | Feature | Local Alternative |
| --- | --- | --- | --- |
| `NODE_ENV`, `APP_PORT`, `APP_URL`, `API_URL`, `VITE_API_BASE_URL` | **Required** | Express + Vite CORS & API URL | `development`, `5000`, `http://localhost:5173` |
| `DATABASE_URL` | **Required** | PostgreSQL 17 + Prisma | Docker `postgres:17` (`lexflow_db`) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | **Required** | JWT & refresh token signing | `openssl rand -hex 32` |
| `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR` | **Required** | Private document vault | `local`, `./uploads` |
| `REDIS_URL` | Optional (R1) / Req (R2) | BullMQ queues & reminders | Docker `redis:7` (`localhost:6379`) |
| `EMAIL_*`, `OBJECT_STORAGE_*`, `MICROSOFT_*`, `SLACK_*`, `TWILIO_*`, `PAYMENT_*`, `SENTRY_DSN` | Optional | External integrations | Mailpit/MinIO/Console/Disabled adapters |

---

## 4. Development Troubleshooting

- **Port 5432 / 6379 conflict**: Override `POSTGRES_PORT` / `REDIS_PORT` in `.env` before starting Docker Compose.
- **Prisma client out of sync**: Re-run `prisma generate` after editing `schema.prisma`.
- **CORS errors in browser**: Ensure `APP_URL` matches the exact Vite origin (`http://localhost:5173`).
