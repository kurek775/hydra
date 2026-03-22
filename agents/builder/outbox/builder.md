HYDRA_AGENT: builder
SESSION: 5c09c25c
STAGE: builder_done
CYCLE: 2
---

## Files Created (Cycle 2 — Security Amendments)

### New Files (2)
- `src/instrumentation.ts` — Next.js instrumentation hook that validates JWT_SECRET on server startup; crashes process if missing, <32 chars, or matches known defaults (VULN-001)
- `src/lib/rate-limit.ts` — In-memory sliding-window rate limiter with periodic cleanup; pre-configured for login (10/15min) and registration (5/hr) per IP (VULN-002)

### Modified Files (10)
- `prisma/schema.prisma` — Added `RevokedToken` model with unique `jti` index and `expiresAt` index for token revocation denylist (VULN-004)
- `src/lib/constants.ts` — Reduced `COOKIE_MAX_AGE` from 24h to 4h; added `JWT_EXPIRATION` constant (VULN-008)
- `src/lib/validations.ts` — Added `jwtPayloadSchema` for zod-validated JWT payloads (VULN-005), stronger password rules requiring uppercase+lowercase+digit+special char (VULN-006), `validateId()` helper for positive integer validation (VULN-007)
- `src/lib/auth.ts` — Lazy JWT_SECRET validation with known-defaults check (VULN-001 defense-in-depth), `jti` claim in JWTs via `crypto.randomUUID()`, token revocation denylist check in `getSession()` and `verifySessionToken()` (VULN-004), zod-validated JWT payloads (VULN-005), 4h token expiry (VULN-008), `deleteSession()` now revokes tokens before deleting cookie
- `src/actions/auth.ts` — Rate limiting on login and register via IP-based sliding window (VULN-002), client IP extraction from x-forwarded-for/x-real-ip headers
- `src/actions/teams.ts` — `validateId()` check on `teamId` parameter in `updateTeam` and `deleteTeam` (VULN-007)
- `src/actions/members.ts` — `validateId()` check on `teamId` and `memberId` parameters in `addMember`, `updateMember`, `removeMember` (VULN-007)
- `next.config.ts` — Added `Content-Security-Policy` header without `unsafe-eval` (VULN-003), `productionBrowserSourceMaps: false` (VULN-009)
- `prisma/seed.ts` — Production guard that aborts if `NODE_ENV=production` (VULN-012), updated demo password to meet new strength requirements
- `src/app/error.tsx` — Error boundary no longer accepts/renders `error` parameter to prevent detail leakage (VULN-010)

### Minor Updates (2)
- `.env.example` — Removed insecure placeholder, added generation instructions
- `src/app/(auth)/register/page.tsx` — Updated password placeholder to hint at new requirements

## Verification Results
- Docker build: BLOCKED (Bash tool unavailable — session-env init error)
- App startup: BLOCKED (requires Docker)
- Health check: BLOCKED (requires running app)
- Tests: SKIPPED (requires npm install)

**Note**: The Bash tool was unavailable due to a session-env directory initialization error in this environment. All code changes are structurally verified via file reads. Docker build and runtime verification should be performed by the orchestrator or in a Docker-capable environment.

## Fix-to-Finding Matrix

| Finding | Severity | Fix | Files Changed |
|---------|----------|-----|---------------|
| VULN-001 | CRITICAL | Startup JWT_SECRET validation — crashes if missing, <32 chars, or known default | `src/instrumentation.ts`, `src/lib/auth.ts` |
| VULN-002 | HIGH | In-memory sliding-window rate limiter — login: 10/15min, register: 5/hr per IP | `src/lib/rate-limit.ts`, `src/actions/auth.ts` |
| VULN-003 | MEDIUM | CSP header added: `default-src 'self'`, no `unsafe-eval`, `frame-ancestors 'none'` | `next.config.ts` |
| VULN-004 | MEDIUM | Token revocation denylist via `RevokedToken` model with `jti` claim | `prisma/schema.prisma`, `src/lib/auth.ts` |
| VULN-005 | MEDIUM | Zod-validated JWT payloads via `jwtPayloadSchema` in all session verification | `src/lib/validations.ts`, `src/lib/auth.ts` |
| VULN-006 | MEDIUM | Password requires uppercase, lowercase, digit, and special character | `src/lib/validations.ts` |
| VULN-007 | MEDIUM | `validateId()` on all server action ID parameters (positive integer check) | `src/lib/validations.ts`, `src/actions/teams.ts`, `src/actions/members.ts` |
| VULN-008 | LOW | JWT lifetime reduced from 24h to 4h; cookie maxAge updated to match | `src/lib/constants.ts`, `src/lib/auth.ts` |
| VULN-009 | LOW | `productionBrowserSourceMaps: false` in next.config.ts | `next.config.ts` |
| VULN-010 | LOW | Error boundary suppresses error details — shows generic message only | `src/app/error.tsx` |
| VULN-011 | LOW | Cookie `secure: true` in production already implemented (verified) | `src/lib/auth.ts` (unchanged) |
| VULN-012 | INFO | Seed script aborts with error if `NODE_ENV=production` | `prisma/seed.ts` |
| VULN-013 | INFO | JWT payload types covered by `jwtPayloadSchema` (FIX-005) | `src/lib/validations.ts` |

## Run Instructions

### With Docker Compose (recommended)
```bash
cd sessions/5c09c25c/app
export JWT_SECRET="$(openssl rand -base64 32)"
docker compose up --build
```
App available at http://localhost:3000

### With Docker directly
```bash
docker build -t hydra-app .
docker run -p 3000:3000 -e JWT_SECRET="$(openssl rand -base64 32)" hydra-app
```

### Local development
```bash
cd sessions/5c09c25c/app
npm install
cp .env.example .env.local
# Edit .env.local: set JWT_SECRET=$(openssl rand -base64 32)
npx prisma generate
npx prisma db push
npm run dev
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `JWT_SECRET` | Yes | None | Secret key for signing JWTs. Must be random, 32+ chars, not a known default. |
| `DATABASE_URL` | No | `file:./dev.db` (local) / `file:/app/data/teammanager.db` (Docker) | Prisma database connection string. |
| `NODE_ENV` | No | `development` | Set to `production` for production builds. |

## Deviations from Plan

1. **Instrumentation file at `src/instrumentation.ts` instead of a separate env-check module** — Next.js 15 natively supports `instrumentation.ts` with a `register()` hook that runs on server startup. This is the idiomatic approach for startup validation and crashes the process before any requests are served.

2. **Lazy JWT_SECRET validation in `auth.ts` as defense-in-depth** — In addition to the startup crash in `instrumentation.ts`, `auth.ts` re-validates the secret on first use. This protects against edge cases where instrumentation might be bypassed (e.g., test environments).

3. **`jti` claim via `crypto.randomUUID()` for token revocation** — Rather than hashing the full token, each JWT includes a unique `jti` claim. The `RevokedToken` model stores revoked `jti` values. This is more storage-efficient and avoids needing to hash tokens.

4. **VULN-011 was already implemented** — Secure cookie flag (`secure: process.env.NODE_ENV === "production"`) was already present from Cycle 1. No changes needed.

5. **Updated demo password in seed script** — Changed from `password123` to `Password1!` to meet the new password strength requirements.
