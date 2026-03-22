HYDRA_AGENT: defender
SESSION: 2d878a5c
STAGE: defender_done
CYCLE: 1
VERDICT: APPROVED
---

## Threat Model

**Assets under protection:**
- Admin credentials (emails, bcrypt password hashes)
- Team data (names, sport labels)
- Member roster data (names, contact emails, role/position strings)
- JWT signing secret
- Database access credentials

**Threat actors:**
1. **Unauthenticated external users** — brute-force login, registration abuse, email enumeration
2. **Authenticated admins (non-owners)** — horizontal privilege escalation, IDOR to access/modify teams owned by other admins

**Trust boundaries:**
- Unauthenticated → Authenticated: JWT verification (`src/middleware/auth.ts`)
- Authenticated → Team Owner: Ownership guard (`team.adminId === req.admin.adminId`)
- Application → Database: Prisma parameterized queries
- Container → Host: Non-root user, minimal port exposure

---

## Security Review

### Authentication & Authorization: PASS

**Findings:**

- JWT via `jose` with HS256, 4-hour expiry, and `jti`-based denylist is a sound design for a single-service API.
- Startup validation of `JWT_SECRET` (minimum 32 chars, banned defaults list, non-empty) prevents weak-secret deployments. Well-designed.
- JWT payload validated with Zod on every request — prevents malformed token exploitation.
- Ownership-based authorization with fail-closed `404 "Team not found"` for both "doesn't exist" and "not authorized" — correctly prevents information leakage about other admins' teams.
- `bcryptjs` with cost factor 12 and timing-safe `compare()` — appropriate for password storage.
- Login endpoint returns generic `401 "Invalid email or password"` — no credential enumeration via login.
- HS256 is acceptable for single-service use where only this API signs and verifies tokens.

No FAIL issues identified.

---

### Data Flow & Storage: PASS

**Findings:**

- Prisma ORM generates parameterized queries — SQL injection risk is negligible.
- All input validated via Zod before reaching handlers. `validate()` middleware replaces `req.body` with parsed output, preventing unvalidated data from leaking through.
- `express.json({ limit: "16kb" })` caps body size — prevents oversized payload abuse.
- Admin emails lowercased and trimmed — prevents duplicate accounts via case variation.
- `passwordHash` mapped to `password_hash` column. The builder must ensure Prisma `select` clauses explicitly exclude `passwordHash` from all admin-facing responses.
- No file uploads, no static file serving — eliminates path traversal and file inclusion vectors.
- `RevokedToken` table with `jti` + `expiresAt` — clean revocation model.
- `onDelete: Cascade` on `Member.team` — deleting a team correctly removes all roster entries.
- Members are simple roster records (name, email, role) — not linked to admin accounts. No cross-referencing risk. The `email` field is contact info, not a credential.

No mass assignment risk: Zod schemas define exact fields accepted, and Prisma operations use explicit field lists.

---

### API Security: CONCERN

**Findings:**

- **Rate limiting is well-specified**: 5/hr register, 10/15min login, 100/15min general. IP-based via `req.ip` with `trust proxy: 1` for Docker compatibility.
- **IDOR mitigated**: All resource access gated by ownership check (`team.adminId === req.admin.adminId`). Autoincrement IDs are predictable but authorization prevents exploitation.
- **CORS disabled by default** — correct for an API-only service.
- All URL params validated as positive integers via Zod — prevents NaN/negative/string injection.

**Concern 1 — Registration email enumeration (Section 4.2, `POST /auth/register`):**
The register endpoint returns `409 "Email already registered"` on duplicate email. This allows an attacker to enumerate valid admin emails. The login endpoint correctly uses a generic `401 "Invalid email or password"`. For consistency, registration could return a generic response regardless of whether the email exists. However, since no email verification is in scope and UX often requires this feedback, this is advisory, not blocking.

**Concern 2 — No pagination on list endpoints (Sections 4.3–4.4):**
`GET /teams` and `GET /teams/:teamId/members` return all records. An admin with thousands of teams or a team with thousands of members would generate very large responses. Adding `?limit=50&offset=0` with sensible defaults would mitigate this performance/availability concern.

---

### Infrastructure & Dependencies: PASS

**Findings:**

- **All dependencies pinned to exact versions** — no `^` or `~`. Prevents supply-chain drift.
- **Multi-stage Dockerfile** — build artifacts only, no source code in production image.
- **Non-root user** (`appuser`, uid 1001) — correct least-privilege container setup.
- **`npm ci --ignore-scripts`** in build stage — prevents malicious `postinstall` scripts during build. Well-considered supply-chain defense.
- **`JWT_SECRET` required via `${JWT_SECRET:?...}`** in Docker Compose — fails loudly if unset.
- **No known CVEs** in the specified dependency versions as of the plan date. All packages are current stable releases.
- **Database credentials** via environment variables, not baked into the image.
- **`.env` gitignored**, `.env.example` with empty values — correct secrets hygiene.

**Concern 3 — Database password has a weak default (Section 7, `docker-compose.yml`):**
`POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-teamapi_dev}` falls back to `teamapi_dev` if unset. While `JWT_SECRET` correctly uses `${JWT_SECRET:?...}` (fail-if-unset syntax), the database password silently defaults to a known value. If someone deploys this Compose file without setting `POSTGRES_PASSWORD`, the database is accessible with a known credential. Recommend changing to `${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set}` for production parity with `JWT_SECRET`.

**Concern 4 — PostgreSQL port exposed to host (`5433:5432`):**
The database port is mapped to the host for development access. In production, this mapping should be removed so the database is only reachable from the Docker network. Advisory since it's documented as dev access.

---

### Business Logic: CONCERN

**Findings:**

- **Simplified member model eliminates dual-ownership confusion**: Members are simple roster records (name, email, freeform role string) with no link to admin accounts. Authorization is cleanly gated through `team.adminId` only — no ambiguity about what "role" means for authorization.
- **Team deletion cascades memberships** — no orphaned records.
- **Freeform `role` field** is a design choice, not a security concern. It stores position labels like "goalkeeper" or "captain" — it carries no authorization semantics.

**Concern 5 — Health endpoint triggers database writes (Section 9.6):**
`GET /health` cleans up expired revoked tokens via `deleteMany`. This endpoint is unauthenticated and hit by Docker HEALTHCHECK every 30 seconds. Issues:
- Health checks should be side-effect-free by convention (monitoring tools, load balancers, and orchestrators expect them to be safe to call at high frequency).
- An external attacker could hit `/health` at high rate to generate excessive `DELETE` queries.
- Recommendation: Move token cleanup to a `setInterval()` timer (e.g., every 5 minutes) in `src/index.ts`. Keep `/health` as a pure read (e.g., `SELECT 1` or return `200`).

**Concern 6 — RevokedToken without logout endpoint documented (Sections 3, 4):**
The plan includes a `RevokedToken` model and says auth middleware checks the denylist, but no logout endpoint (`POST /auth/logout` or `DELETE /auth/session`) is specified in the API contract. Either add a logout endpoint that inserts into `revoked_tokens`, or remove the denylist check from the auth middleware to avoid dead code and unnecessary DB queries on every authenticated request. If keeping the model for future use, the auth middleware should skip the denylist check until a revocation mechanism exists.

---

## Advisory Concerns (Summary)

1. **Registration email enumeration** — `POST /auth/register` 409 response reveals whether an email is registered. Consider a generic response if/when email verification is added. *(Section 4.2)*

2. **No pagination** — `GET /teams` and `GET /teams/:teamId/members` return unbounded result sets. Add `limit`/`offset` with sensible defaults (e.g., limit=50). *(Sections 4.3, 4.4)*

3. **Database password weak default** — `docker-compose.yml` uses `${POSTGRES_PASSWORD:-teamapi_dev}`. Change to `${POSTGRES_PASSWORD:?...}` for production parity with `JWT_SECRET`. *(Section 7)*

4. **Dev database port exposure** — Port `5433` mapping should be removed or documented as dev-only in production deployments. *(Section 7)*

5. **Health check side effects** — Move revoked token cleanup from `GET /health` to a periodic timer. Health endpoints should be read-only. *(Section 9.6)*

6. **RevokedToken without logout endpoint** — Either add `POST /auth/logout` to the API contract or skip the denylist check in auth middleware until a revocation mechanism is implemented. Avoids dead code and unnecessary DB round-trips. *(Sections 3, 4, 5.1)*
