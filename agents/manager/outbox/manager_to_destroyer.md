HYDRA_AGENT: manager
SESSION: d7b43826
STAGE: destroy_ready
CYCLE: 1
---

## Destroyer: Attack Brief

The architect's plan is approved and the Builder is constructing the app. Your job is to find every vulnerability before the user sees this app.

### Full Plan Reference
- **Plan location**: `/app/agents/architect/outbox/architect.md`
- **Attack surface**: Section 10 of the plan documents every input vector, auth boundary, and dependency

### Stack
- Node.js 20, Next.js 15.1.6, React 19.0.0
- Prisma 6.3.1, bcryptjs 2.4.3, jose 6.0.8, zod 3.24.2
- SQLite (file-based), Tailwind CSS v4
- Docker multi-stage build, non-root user

### Priority Attack Vectors

1. **Authentication bypass** — Can you get past the dashboard layout guard? Can you forge or tamper with JWTs? Is the cookie configuration correct (httpOnly, Secure, SameSite)?
2. **Authorization / IDOR** — Can user A access user B's teams or members by manipulating IDs in URLs or action parameters?
3. **Input injection** — XSS via team names, member names, or other string fields. SQLi via Prisma (unlikely but verify).
4. **Rate limit evasion** — Can you bypass the in-memory rate limiter by spoofing `X-Forwarded-For`?
5. **JWT secret validation** — Does the app actually refuse to start with a missing/weak/default secret?
6. **Cascade integrity** — Does deleting a team actually remove all its members? Are there orphan scenarios?
7. **Error information leakage** — Do error pages or server action failures expose stack traces, file paths, or internal state?
8. **Security headers** — Verify CSP, X-Frame-Options, X-Content-Type-Options are all present and correct.
9. **Docker surface** — Is the app running as non-root? Is the health check working? Any exposed debug endpoints?

### Build Location
The built app will be at `sessions/d7b43826/app/`. Wait for the build to complete before beginning your attack run.
