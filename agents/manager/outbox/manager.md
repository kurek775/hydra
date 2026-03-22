HYDRA_AGENT: manager
SESSION: 2d878a5c
STAGE: build_phases
CYCLE: 1
---

# Build Phases — Sporting Event Admin API

## Phase 1: Project Scaffold & Data Models

**Sequential — everything else depends on this.**

### Files to create
- `package.json` — Node 20, Express, TypeScript, Prisma, jose, bcryptjs, zod, helmet, express-rate-limit
- `tsconfig.json` — strict mode, ES2022 target, Node module resolution
- `prisma/schema.prisma` — PostgreSQL datasource, all 4 models below
- `src/index.ts` — Express app entry point (placeholder, wires up in Phase 3)

### Models (Prisma schema)
```
Admin        { id, email (unique), passwordHash, createdAt }
Team         { id, name, sportType, adminId (FK → Admin), createdAt, updatedAt }
Member       { id, name, email, role, teamId (FK → Team), createdAt, updatedAt }
RevokedToken { id, jti (unique, indexed), expiresAt }
```
- `Team.adminId` → `Admin.id` with `onDelete: Cascade`
- `Member.teamId` → `Team.id` with `onDelete: Cascade`

### Startup validation
- `src/config.ts` — read `JWT_SECRET`, `DATABASE_URL` from env. **Fail hard** if `JWT_SECRET` is missing or < 32 chars. Export typed config object.

### Done when
- `npx prisma generate` succeeds
- `npx prisma migrate dev` creates all tables
- App boots and exits cleanly with valid env

---

## Phase 2: Authentication

**Sequential — depends on Phase 1.**

### Files to create
- `src/middleware/auth.ts` — JWT verification middleware. Extract Bearer token, verify with `jose`, attach `adminId` to `req`. Reject with 401 on failure.
- `src/routes/auth.ts` — Express router:
  - `POST /auth/register` — Zod-validate body `{ email, password }`. Hash password (bcryptjs cost 12). Create Admin. Return 201 + JWT.
  - `POST /auth/login` — Validate credentials, return 200 + JWT.
  - `POST /auth/logout` — Add token's `jti` to `RevokedToken`. Return 204. *(Addresses Defender concern #6.)*
- `src/lib/jwt.ts` — `signToken(adminId)` and `verifyToken(token)` helpers using `jose` HS256. Include `jti` claim. Check denylist on verify.
- `src/lib/password.ts` — `hashPassword` and `comparePassword` wrappers.

### Validation rules
- Email: valid format, max 255 chars
- Password: min 8 chars, max 72 chars (bcrypt limit)

### Security
- Rate limit on `/auth/*`: 10 req/min per IP (express-rate-limit)
- Registration returns generic `409 Conflict` — no "email already exists" message *(Defender concern #1)*

### Done when
- Register → Login → access protected route works
- Invalid/expired/revoked token → 401
- Missing secret → app refuses to start

---

## Phase 3: Core CRUD — Teams & Members

**Depends on Phase 2. Teams and Members routes can be built in parallel once auth middleware exists.**

### Files to create
- `src/routes/teams.ts` — Express router, all routes behind auth middleware:
  - `POST   /teams`       — Create team. Zod body: `{ name, sportType }`.
  - `GET    /teams`        — List teams for `req.adminId` only.
  - `GET    /teams/:id`    — Get team + members. Ownership guard.
  - `PUT    /teams/:id`    — Update team. Ownership guard.
  - `DELETE /teams/:id`    — Delete team (cascade deletes members). Ownership guard.
- `src/routes/members.ts` — Express router, all routes behind auth middleware:
  - `POST   /teams/:teamId/members`       — Add member. Zod body: `{ name, email, role }`.
  - `GET    /teams/:teamId/members`        — List members. Ownership guard on parent team.
  - `GET    /teams/:teamId/members/:id`    — Get member. Ownership guard.
  - `PUT    /teams/:teamId/members/:id`    — Update member. Ownership guard.
  - `DELETE /teams/:teamId/members/:id`    — Remove member. Ownership guard.
- `src/middleware/ownership.ts` — Reusable helper: given `teamId` and `req.adminId`, verify the team belongs to the admin. 404 if not found or not owned (fail-closed, no information leak).

### Validation rules (Zod)
- Team name: string, 1–100 chars, trimmed
- Sport type: string, 1–50 chars, trimmed
- Member name: string, 1–100 chars, trimmed
- Member email: valid format, max 255 chars
- Member role: string, 1–50 chars, trimmed
- All `:id` and `:teamId` params: valid UUID format

### Done when
- Full CRUD for teams and members works behind auth
- Admin A cannot see/modify Admin B's data (returns 404)
- Cascade delete verified: deleting team removes its members

---

## Phase 4: Health, Error Handling & Security Hardening

**Depends on Phase 3 (needs routes registered to apply global middleware). Can partially overlap with late Phase 3 work.**

### Files to create / modify
- `src/routes/health.ts`:
  - `GET /health` — Returns `{ status: "ok" }`. DB check via `SELECT 1` read-only query *(Defender concern #5 — no writes)*.
- `src/middleware/errorHandler.ts` — Global Express error handler. Returns generic JSON `{ error: "message" }`. Never leaks stack traces or internal paths in non-dev mode.
- Modify `src/index.ts` — Wire everything together:
  - `helmet()` for security headers (CSP, X-Frame-Options, X-Content-Type-Options)
  - `express.json({ limit: '16kb' })` body cap
  - Mount all route groups
  - Global error handler last

### Done when
- `/health` returns 200 with read-only DB check
- Unknown routes → 404 JSON
- Unhandled errors → 500 with no stack trace
- Security headers present on all responses

---

## Phase 5: Docker & Compose

**Depends on Phase 4 (needs complete app to containerize).**

### Files to create
- `Dockerfile` — Multi-stage build:
  - Stage 1 (`builder`): install deps, generate Prisma client, compile TS
  - Stage 2 (`runner`): copy built output + node_modules, non-root user (`node`), expose port 3000, `CMD` runs migrations then starts server
- `docker-compose.yml`:
  - `db` service: PostgreSQL 16, health check (`pg_isready`), **strong default password** *(Defender concern #3)*, volume for persistence, **no host port binding** *(Defender concern #4 — only expose via Docker network)*
  - `app` service: depends_on `db` (condition: service_healthy), env vars for `DATABASE_URL` and `JWT_SECRET`, port 3000→3000
- `.dockerignore` — node_modules, .git, dist, .env
- `start.sh` (entrypoint script) — run `prisma migrate deploy`, then `node dist/index.js`

### Done when
- `docker compose up` from clean state → app accessible at `localhost:3000`
- `/health` returns 200
- Full CRUD workflow works through Docker

---

## Parallelization Summary

```
Phase 1 ──→ Phase 2 ──→ Phase 3 ──→ Phase 4 ──→ Phase 5
                         ├─ teams.ts   (parallel)
                         └─ members.ts (parallel)
```

- **Strictly sequential**: Phases 1→2→3→4→5 (each depends on the prior)
- **Parallel within Phase 3**: `teams.ts` and `members.ts` can be built simultaneously once `auth.ts` middleware and `ownership.ts` are in place
- **Partial overlap**: Phase 4 error handling/helmet can start while Phase 3 routes are being finalized

---

## Defender Advisory Incorporation

| # | Concern | Addressed in |
|---|---------|-------------|
| 1 | Email enumeration on register | Phase 2 — generic 409 response |
| 2 | No pagination on lists | Out of scope per brief ("no pagination for v1") |
| 3 | Weak default DB password | Phase 5 — strong password in compose |
| 4 | Dev DB port exposed | Phase 5 — no host port binding for DB |
| 5 | Health endpoint DB writes | Phase 4 — read-only `SELECT 1` |
| 6 | Missing logout endpoint | Phase 2 — `POST /auth/logout` added |
