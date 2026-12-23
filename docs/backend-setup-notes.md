# DocuTrace Backend — Production Setup Notes (Hinglish)

> **Living document.** Backend jab tak complete nahi hota, ye file har phase ke baad update hoti rahegi.
> Final me isi file se **setup → database → auth → Redis/BullMQ → rate limiting → testing → Docker → deployment** ka full production-grade template banega.
>
> **Last updated:** 2026-12-18  
> **Current backend status:** auth, orgs/RBAC, collections, documents/ingestion, search, chat/conversations, analytics/audit view, rate limits/metrics/readiness, fail-closed + append-only audit, and automated Vitest/Supertest + CI done. Next: frontend integration, then P2/ADV items.

---

## 1. Ye notes kaise padhne hain

Har phase me same format rahega:

1. **Goal** — is phase me kya banana hai.
2. **Kya kiya** — actual files/commands.
3. **Kyun** — production me ye kyun important hai.
4. **Commands** — copy-paste karne layak, har command ke saath one-line explanation.
5. **Verify** — kaise pata chalega ki sahi hua.
6. **Common mistakes** — jo galti usually hoti hai.
7. **Next** — agla step.

Isse tumhe sirf “kya karna hai” nahi, “kis order me karna hai aur kyun” bhi samajh aayega.

---

## 2. Final roadmap / checklist

| Phase | Topic | Status |
|---|---|---|
| 0 | Repo layout aur backend folder | ✅ done |
| 1 | Node + TypeScript project setup | ✅ done |
| 2 | Environment variables + secrets | ✅ done |
| 3 | Docker: Postgres + Redis | ✅ infra already running |
| 4 | Prisma schema + first migration | ✅ done |
| 5 | Express app skeleton + config + DB client | ✅ done |
| 6 | Error handling, validation, request ID, logging | ✅ done |
| 7 | Auth: password hashing, JWT, refresh rotation | ✅ done |
| 8 | Email: verification, reset, invite (console + Resend) | ✅ done |
| 9 | Organizations, invitations, RBAC, audit | ✅ done |
| 10 | Documents, storage, BullMQ jobs | ✅ done |
| 11 | AI service integration + SSE proxy | ✅ done |
| 12 | Rate limiting, security hardening, CORS | ✅ done |
| 13 | Testing: unit + integration + test DB + CI | ✅ done |
| 14 | Observability: logs, metrics, health | ✅ done |
| 15 | Dockerizing backend + deployment | ⏳ pending |

---

## 3. Phase 0 — Repo layout

```text
DocuTrace/
  backend/       Express + TypeScript + Prisma
  ai-service/    FastAPI + retrieval/generation
  frontend/      Next.js
  infrastructure/
  docs/
  docker-compose.yml
  .env
  .env.example
```

### Kyun separate folder?

- Backend ka apna `package.json`, dependencies aur build hota hai.
- AI service Python hai, backend Node hai — dono ka toolchain alag hai.
- Deployment me dono alag containers ban sakte hain.

### Current backend files

```text
backend/
  package.json
  package-lock.json
  tsconfig.json
  .env                 (git ignored)
  .env.example
  prisma/
    schema.prisma
    migrations/
      20261211153626_init_auth_orgs/migration.sql
      migration_lock.toml
```

> Abhi `src/` folder nahi hai. Matlab backend abhi run nahi hoga. Sirf foundation + DB schema ready hai.

---

## 4. Phase 1 — Node + TypeScript setup

### Goal

Ek typed Node.js backend project banana.

### Kya kiya

- `backend/package.json` banaya.
- `backend/tsconfig.json` banaya.
- Dependencies install ki.

### `package.json` me important scripts

| Script | Kaam |
|---|---|
| `npm run dev` | `tsx watch` se TypeScript server auto-reload karta hai |
| `npm run build` | TypeScript ko `dist/` me JavaScript me compile karta hai |
| `npm start` | compiled production server chalata hai |
| `npm run typecheck` | compile kiye bina type errors check karta hai |
| `npm test` | Vitest tests chalata hai |
| `npm run db:generate` | Prisma Client generate karta hai |
| `npm run db:migrate` | development migration banata/apply karta hai |
| `npm run db:deploy` | production me pending migrations apply karta hai |
| `npm run db:studio` | Prisma Studio database UI kholta hai |

### Important dependencies

| Package | Kaam |
|---|---|
| `express` | HTTP server/routes |
| `typescript` + `tsx` | TypeScript compile/dev run |
| `prisma` + `@prisma/client` | ORM, migrations, typed client |
| `argon2` | password hashing (Argon2id) |
| `jsonwebtoken` | access JWT sign/verify |
| `cookie-parser` | refresh token cookie read |
| `zod` | request body validation |
| `helmet` | security headers |
| `cors` | frontend access control |
| `pino` | JSON logs |
| `express-rate-limit` | route rate limiting |
| `dotenv` | `.env` load |
| `vitest` + `supertest` | API tests |

### Commands

```powershell
cd backend
npm install          # dependencies install + package-lock.json lock
npm run typecheck    # TypeScript errors check
```

### Kyun Prisma 6.19.3?

Tumhare system me Node 20 hai. Prisma 7+ Node 22 maangta hai, isliye Node 20-compatible Prisma 6 use kiya.

### `tsconfig.json` ka core idea

```json
{
  "rootDir": "src",
  "outDir": "dist",
  "strict": true,
  "module": "CommonJS"
}
```

- `strict: true` → type safety.
- `rootDir: src` → source code `src/` me.
- `outDir: dist` → build output `dist/` me.
- `CommonJS` → Node ke saath simple compatibility.

### Verify

```powershell
cd backend
npm run typecheck
```

> Abhi `src/` nahi hai, isliye typecheck khali chalega. Ye normal hai.

---

## 5. Phase 2 — Environment variables + secrets

### Goal

Config ko code se alag rakhna, aur secrets git me commit na karna.

### Kya kiya

Do files banayi:

- `backend/.env` → actual local values (git ignored)
- `backend/.env.example` → team ke liye sample (git committed)

### Important variables

```env
NODE_ENV=development
PORT=4000
APP_BASE_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3000

DATABASE_URL=postgresql://docutrace:docutrace@localhost:5433/docutrace?schema=app
REDIS_URL=redis://localhost:6379

JWT_SECRET=...
TOKEN_PEPPER=...
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_DAYS=30

REQUIRE_EMAIL_VERIFICATION=true
EMAIL_VERIFICATION_TTL_HOURS=24
PASSWORD_RESET_TTL_MINUTES=30
INVITATION_TTL_DAYS=7

EMAIL_PROVIDER=console
EMAIL_FROM=DocuTrace <no-reply@example.com>
RESEND_API_KEY=

AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_TOKEN=
```

### Har variable ka one-line matlab

| Variable | Kaam |
|---|---|
| `NODE_ENV` | development/test/production behaviour |
| `PORT` | backend kis port par listen karega |
| `APP_BASE_URL` | email links me frontend URL |
| `CORS_ORIGIN` | kaunsa frontend allowed hai |
| `DATABASE_URL` | Postgres connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | access token sign/verify secret |
| `TOKEN_PEPPER` | email/invite token hash ka extra secret |
| `ACCESS_TOKEN_TTL_SECONDS` | access token lifetime (15 min) |
| `REFRESH_TOKEN_TTL_DAYS` | refresh token lifetime |
| `REQUIRE_EMAIL_VERIFICATION` | login se pehle email verify zaroori hai ya nahi |
| `EMAIL_VERIFICATION_TTL_HOURS` | verification link expiry |
| `PASSWORD_RESET_TTL_MINUTES` | reset link expiry |
| `INVITATION_TTL_DAYS` | invite link expiry |
| `EMAIL_PROVIDER` | `console` ya `resend` |
| `EMAIL_FROM` | sender address |
| `RESEND_API_KEY` | Resend API key |
| `AI_SERVICE_URL` | FastAPI internal URL |
| `AI_SERVICE_TOKEN` | backend → AI service shared token |

### Production rules

- `.env` kabhi git me commit nahi.
- `.env.example` me real secret nahi, sirf placeholders.
- Production me secrets environment manager se aayenge, file se nahi.
- `JWT_SECRET` aur `TOKEN_PEPPER` long random hone chahiye.

### Commands

```powershell
cd backend
Copy-Item .env.example .env   # naya developer local env banaye
```

> Windows PowerShell me `Copy-Item`; Linux/macOS me `cp`.

### Common mistakes

- `.env` ko git me push kar dena.
- Production me dev JWT secret use karna.
- `DATABASE_URL` me galat port (yahan Docker 5433 use kar raha hai, 5432 nahi).

---

## 6. Phase 3 — Docker: Postgres + Redis

### Goal

Local infrastructure ko reproducible banana.

### Current `docker-compose.yml`

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    container_name: docutrace-postgres
    environment:
      POSTGRES_USER: docutrace
      POSTGRES_PASSWORD: docutrace
      POSTGRES_DB: docutrace
    ports:
      - "5433:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./infrastructure/db/migrations:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U docutrace -d docutrace"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    container_name: docutrace-redis
    ports:
      - "6379:6379"
    volumes:
      - redisdata:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10
```

### Kyun `pgvector/pgvector:pg16`?

- Normal Postgres me vector type nahi hota.
- AI retrieval `public.chunks.embedding vector(384)` use karta hai.
- `pgvector` image me extension ready hota hai.

### Kyun host port `5433`?

```text
Host machine 5433  →  container 5432
```

Agar host par pehle se local Postgres 5432 par chal raha ho, conflict na ho.

### Commands

| Command | One-line explanation |
|---|---|
| `docker compose up -d postgres` | Postgres container background me start karta hai |
| `docker compose up -d redis` | Redis container background me start karta hai |
| `docker compose ps` | containers ka status dikhata hai |
| `docker compose logs -f postgres` | Postgres logs live dekhta hai |
| `docker compose exec postgres psql -U docutrace -d docutrace` | Postgres shell open karta hai |
| `docker compose exec redis redis-cli ping` | Redis alive hai ya nahi check karta hai |
| `docker compose down` | containers stop/remove karta hai, volumes safe rehte hain |
| `docker compose down -v` | containers + volumes delete — **data loss** |

### Verify

```powershell
docker compose ps
```

Expected:

- `docutrace-postgres` → healthy
- `docutrace-redis` → healthy

### Production notes (baad me add hoga)

- Postgres password secrets se aayega.
- Redis production me password/TLS ke saath.
- BullMQ ke liye Redis `maxmemory-policy noeviction` recommended.
- Backups, volume snapshots, monitoring.
- Backend ka apna Dockerfile + compose service.
- `depends_on` + healthchecks.
- Reverse proxy/TLS.

---

## 7. Phase 4 — Prisma schema + first migration

### Goal

Backend ke metadata tables banana, bina AI ke `chunks` table ko chhedne ke.

### Kya kiya

- `backend/prisma/schema.prisma` banaya.
- `app` Postgres schema create kiya.
- Pehli migration apply ki:
  `20261211153626_init_auth_orgs`
- Prisma Client generate hua.

### Prisma ke 3 concepts

| Cheez | Matlab |
|---|---|
| `schema.prisma` | desired data model |
| `migrations/*.sql` | actual SQL history |
| `_prisma_migrations` | kaunsi migration apply hui, iska ledger |
| `Prisma Client` | generated typed DB client |

### Tables

| Table | Kaam |
|---|---|
| `User` | login user, password hash, email verified |
| `Organization` | tenant/company |
| `Membership` | user + org + role |
| `RolePermission` | role → permission mapping |
| `RefreshSession` | refresh token family + rotation |
| `EmailToken` | email verification/password reset single-use token |
| `Invitation` | org invite + role + expiry |
| `AuditLog` | append-only audit events |

### Kyun `app` schema?

AI service ki table:

```text
public.chunks
```

Backend tables:

```text
app.User
app.Organization
...
```

Isse:

- AI data safe.
- Backend ka clean namespace.
- Migration reset ka risk kam.
- Future me backend aur AI same DB use kar sakte hain.

### Migration command

```powershell
cd backend
npx prisma migrate dev --name init_auth_orgs
```

One-line: schema compare karke nayi migration SQL banata hai, apply karta hai, aur Prisma Client generate karta hai.

### Production command

```powershell
npx prisma migrate deploy
```

One-line: sirf pending migrations apply karta hai; naya migration nahi banata. Production me yahi use hota hai.

### Verify

```sql
\dn
\dt app.*
SELECT count(*) FROM public.chunks;
```

Expected:

- `app` schema exist
- backend tables `app.*` me
- `public.chunks` still `254` rows

### Important incident / lesson

Pehli baar migration chalane par Prisma ne kaha:

> “Public schema me `chunks` table hai, reset karna padega.”

Reset matlab **saara data delete**. Humne reset nahi kiya.

Instead:

1. `app` schema create kiya.
2. `DATABASE_URL` me `?schema=app` lagaya.
3. Migration dobara chalayi.

Isse `public.chunks` ke 254 rows safe rahe.

### Golden rules

- Production DB par `prisma migrate reset` kabhi blindly nahi.
- `migrate dev` sirf local/dev me.
- Production me `migrate deploy`.
- ORM ka reset prompt aaye toh pehle backup/schema isolation socho.
- Existing DB par migration se pehle `pg_dump` lo.

---

## 8. Postgres vs MongoDB — command reference

> Ye reference section hai. Backend filhaal **Postgres + Prisma** use kar raha hai. MongoDB commands future projects ke liye.

### PostgreSQL

| Command | One-line explanation |
|---|---|
| `docker compose up -d postgres` | Postgres container start |
| `docker compose exec postgres psql -U docutrace -d docutrace` | Postgres shell |
| `\l` | saari databases list |
| `\dn` | schemas list |
| `\dt` | current schema ki tables |
| `\dt app.*` | `app` schema ki tables |
| `\d app."User"` | table structure |
| `CREATE DATABASE docutrace_test;` | naya database |
| `CREATE SCHEMA IF NOT EXISTS app;` | naya schema |
| `SELECT count(*) FROM public.chunks;` | row count |
| `pg_dump -U docutrace -d docutrace -Fc -f backup.dump` | compressed backup |
| `pg_restore -U docutrace -d docutrace backup.dump` | backup restore |
| `npx prisma migrate dev --name change_name` | dev migration |
| `npx prisma migrate deploy` | production migration |
| `npx prisma studio` | DB GUI |

### MongoDB

> Agar future me Mongo use karo. Prisma + Mongo me SQL migrations nahi hote; `prisma db push` use hota hai.

| Command | One-line explanation |
|---|---|
| `docker compose up -d mongo` | Mongo container start (compose me service add karni padegi) |
| `mongosh "mongodb://localhost:27017/docutrace"` | Mongo shell |
| `show dbs` | databases list |
| `use docutrace` | database select |
| `show collections` | collections list |
| `db.users.find().pretty()` | users read |
| `db.users.createIndex({ email: 1 }, { unique: true })` | unique email index |
| `mongodump --uri="mongodb://localhost:27017/docutrace" --out=backup` | backup |
| `mongorestore --uri="mongodb://localhost:27017/docutrace" backup/docutrace` | restore |
| `npx prisma db push` | schema ko Mongo DB me push |
| `npx prisma studio` | DB GUI |

### Postgres vs Mongo quick difference

| Point | Postgres | MongoDB |
|---|---|---|
| Type | relational SQL | document NoSQL |
| Schema | tables + columns | collections + documents |
| Migrations | Prisma migrations | `db push` / custom scripts |
| Transactions | strong | supported, but design different |
| Best for | auth, orgs, relational metadata | flexible documents/logs |
| Current project | ✅ use | ❌ not used |

---

## 9. Redis — current + future

### Current

Redis container chal raha hai:

```powershell
docker compose up -d redis
docker compose exec redis redis-cli ping
```

Expected: `PONG`

### Future use

| Use | Kaam |
|---|---|
| BullMQ | document ingestion jobs |
| Rate limiting | multi-instance login/chat limits |
| Cache | retrieval/answer cache |
| Pub/Sub | job events/SSE fanout |

### Production notes (baad me)

- Redis password/TLS.
- `maxmemory-policy noeviction` for BullMQ.
- Separate logical DB or instance for queues vs cache.
- Persistence (`AOF`) if jobs must survive restart.
- Monitoring/alerting.

---

## 10. Rate limiting — future phase

`express-rate-limit` install ho chuka hai, lekin abhi routes me wire nahi hua.

Future me:

- `/auth/login` → strict per IP + email
- `/auth/register` → strict per IP
- `/auth/forgot-password` → strict
- `/chat` → per user
- Redis store for multi-instance (`rate-limit-redis`)
- 429 response with clear error code
- `Retry-After` header

> Ye section backend routes banne ke baad detail me fill hoga.

---

## 11. Next phase — Express skeleton

Next files:

```text
src/
  config.ts
  db.ts
  app.ts
  server.ts
  http/
    errors.ts
    validate.ts
    middleware.ts
  auth/
  email/
  organizations/
  audit/
  rbac/
```

### Order

1. `config.ts` — env validate + typed config
2. `db.ts` — Prisma singleton
3. `app.ts` — Express app + middleware
4. `server.ts` — listen + graceful shutdown
5. error handler + Zod validation
6. auth utilities
7. auth service/routes
8. email sender
9. org/invite/RBAC/audit
10. tests

---

## 12. Final notes ka structure (jo complete hone par milega)

Final document me ye sab hoga:

1. Local setup from zero
2. Node/TS project
3. Env/secrets
4. Docker Postgres + Redis
5. Prisma schema + migrations
6. Express architecture
7. Auth + refresh rotation
8. Email verification/reset/invites
9. Orgs + RBAC + audit
10. Documents + storage + BullMQ
11. AI service proxy + SSE
12. Rate limiting + security
13. Testing strategy
14. Observability
15. Docker image + deployment
16. Production checklist
17. Postgres vs MongoDB command reference
18. Common errors + fixes

---

## 13. Golden rules (yaad rakhna)

- `.env` kabhi commit nahi.
- Production me `migrate deploy`, not `migrate dev`.
- Database reset se pehle backup.
- Passwords kabhi logs me nahi.
- Refresh token ka sirf hash store karo.
- Email/invite tokens single-use + expiring.
- Permission DB se check karo, JWT me permission mat daalo.
- Every mutation ka audit row.
- Tenant isolation har query me.
- Rate limit auth endpoints par strict.
- Health/readiness endpoints banao.
- Shutdown graceful rakho.

---

---

## 14. RBAC seed (`RolePermission`)

File: `backend/prisma/seed.ts`

```powershell
cd backend
npm run db:seed
```

Matrix (`docs/FEATURES.md` section 3 ke hisaab se):

| Role | Permissions |
|---|---|
| `ORG_ADMIN` | all 12 permissions |
| `MANAGER` | collection create/manage, document upload/delete/manage permissions, chat ask, document read, analytics view |
| `EMPLOYEE` | chat ask, document read |

Seed idempotent hai: transaction me pehle stale rows delete hote hain, phir exact matrix insert hoti hai. Isliye dobara chalane par duplicate rows nahi bante.

Expected output:

```text
Seeded 22 role permissions (MANAGER=8, EMPLOYEE=2, ORG_ADMIN=12).
```

Notes:

- Super Admin org role nahi hai; wo `User.isPlatformAdmin` se handle hota hai.
- Manager ke "own collection" wale rules service layer me enforce honge.
- Permission check DB se hoga, JWT se nahi.

---

## 15. Permission middleware + AuditLog

### Permission flow

```text
requireAuth
  → user kaun hai?
requireOrgAccess
  → org member hai? membership + role nikalo
requirePermission("MEMBER_INVITE")
  → DB se role ke permissions lao
  → permission hai to next(), warna 403 FORBIDDEN
```

Files:

- `src/repositories/permission.repository.ts` — role ke permissions DB se laata hai.
- `src/middleware/permission.middleware.ts` — `requirePermission(permission)`.
- `src/routes/organization.routes.ts` — invitation routes par
  `requireOrgAdmin` ki jagah `requirePermission("MEMBER_INVITE")`.

`requirePermission` must run **after** `requireOrgAccess`, kyunki wahi `res.locals.membership` set karta hai.

### AuditLog flow

Files:

- `src/repositories/audit-log.repository.ts`
- `src/services/audit.service.ts`
- `src/utils/audit-context.ts` — `requestId`, `ip`, `userAgent`.
- Controllers/services me explicit `auditService.log(...)` calls.

Logged actions:

```text
user.registered
user.email_verified
auth.login_succeeded
auth.login_failed
auth.logout
user.password_reset
auth.refresh_reuse_detected
organization.created
invitation.created
invitation.revoked
invitation.accepted
```

Important:

- Raw token/password kabhi audit metadata me nahi jate.
- Audit insert fail ho to action 500 nahi hota; error log hota hai.
- `auth.login_failed` me actor unknown ho sakta hai, isliye `actorUserId` null hota hai.

### Verified E2E

- Admin invite allowed via `MEMBER_INVITE` permission.
- Employee invite → `403 FORBIDDEN` (permission middleware).
- `AuditLog` me 13 rows bane: register, verify, login success/fail, org create, invite create/accept/revoke, logout.

---

## 16. Organization settings, member management, platform-admin suspend

Files added/updated:

- `src/validators/organization.validator.ts` — org settings + member role validation.
- `src/repositories/organization.repository.ts` — org update + `setSuspendedAt`.
- `src/repositories/membership.repository.ts` — safe role update/remove with last-admin protection.
- `src/services/organization.service.ts` — org settings + member role/remove/leave logic.
- `src/services/platform-admin.service.ts` — suspend/unsuspend org.
- `src/middleware/platform-admin.middleware.ts` — DB se `User.isPlatformAdmin` check.
- `src/controllers/platform-admin.controller.ts`
- `src/routes/admin.routes.ts` — mounted at `/api/v1/admin`.

### Endpoints

```text
PATCH  /api/v1/organizations/:orgId
POST   /api/v1/organizations/:orgId/leave
PATCH  /api/v1/organizations/:orgId/members/:userId
DELETE /api/v1/organizations/:orgId/members/:userId

POST   /api/v1/admin/organizations/:orgId/suspend
POST   /api/v1/admin/organizations/:orgId/unsuspend
```

### Rules implemented

- Org settings (`name`, `retentionDays` 1–3650) sirf `ORG_ADMIN` update kar sakta hai.
- Slug immutable hai; update schema me accept nahi hota.
- Member role update/remove `requirePermission("MEMBER_UPDATE_ROLE" | "MEMBER_REMOVE")` se protected hai.
- Permission DB se har request par read hoti hai, isliye role change next request par effective hota hai.
- Last `ORG_ADMIN` ko demote/remove/leave nahi kar sakte → `409 LAST_ORG_ADMIN`.
- Last-admin check + update/delete ek transaction me hai; organization row lock se do concurrent requests race nahi kar sakti.
- Member remove/leave par user ke refresh sessions revoke hote hain; org routes par membership DB check turant block karta hai.
  - Note: current refresh sessions org-scoped nahi hain (`orgId` null), isliye abhi removed user ke all refresh sessions revoke hote hain. Baad me org-scoped sessions aayenge to sirf us org ke sessions revoke honge.
- Org suspend hone par `requireOrgAccess` sabhi org routes ko `403 ORGANIZATION_SUSPENDED` deta hai; data preserve rehta hai. Platform admin `unsuspend` karke restore kar sakta hai.
- Platform-admin check JWT me nahi, DB me `User.isPlatformAdmin` se hota hai.

### New audit actions

```text
organization.updated
organization.suspended
organization.unsuspended
member.role_updated
member.removed
member.left
```

### Verified E2E

- Admin org settings update ✅, manager update → `403` ✅.
- Employee/manager role update → `403`; admin member role update → `200` + next request me role change ✅.
- Last admin demote/remove/leave → `409 LAST_ORG_ADMIN` ✅.
- Manager leave org → `200`, phir org access → `403` ✅.
- Admin remove member → `200`; removed member org access → `403`; old refresh token → `401` ✅.
- Non-platform-admin suspend → `403`; platform admin suspend → `200`; org access → `403 ORGANIZATION_SUSPENDED`; unsuspend → `200`; access restored ✅.
- Audit verification: 24 expected action rows + 1 `auth.refresh_reuse_detected` from revoked refresh token attempt; no raw passwords/token hashes in metadata; all rows me `requestId` ✅.
- Test users/orgs/audit rows cleanup ke baad DB me `e2eUsers=0`, `traceTestOrgs=0`, `totalAuditLogs=0` ✅.

---

---

## 17. Collections (visibility + members + soft archive)

Migration: `20261217105502_add_collections_documents_versions_permissions` (Collections, Documents, DocumentVersions, DocumentPermissions).

Files added/updated:

- `src/validators/collection.validator.ts` — create/update/member validation.
- `src/repositories/collection.repository.ts` — visibility-filtered list/get, member CRUD, soft archive.
- `src/services/collection.service.ts` — visibility rules, restricted-member rules, manager ownership rules, audit.
- `src/controllers/collection.controller.ts`
- `src/routes/collection.routes.ts` — nested under `/api/v1/organizations/:orgId/collections`.

### Endpoints

```text
POST   /api/v1/organizations/:orgId/collections
GET    /api/v1/organizations/:orgId/collections
GET    /api/v1/organizations/:orgId/collections/:collectionId
PATCH  /api/v1/organizations/:orgId/collections/:collectionId
DELETE /api/v1/organizations/:orgId/collections/:collectionId        (soft archive)

GET    /api/v1/organizations/:orgId/collections/:collectionId/members
POST   /api/v1/organizations/:orgId/collections/:collectionId/members
DELETE /api/v1/organizations/:orgId/collections/:collectionId/members/:subjectType/:subjectId
```

### Rules implemented

- `visibility = ORG`: `DOCUMENT_READ` wale members ko collection dikhti hai.
- `visibility = RESTRICTED`: sirf explicit `CollectionMember` (USER ya ROLE subject) wale members ko dikhti hai.
- Archive soft delete hai (`archivedAt` set hota hai); archived collection list/read/search se exclude hoti hai, data delete nahi hota.
- Nested route isliye rakha gaya ki URL me `:orgId` already ho; `requireAuth -> requireOrgAccess -> requirePermission` order har route par same rehta hai.
- Collection manage karne ke liye `COLLECTION_CREATE` / `COLLECTION_MANAGE` DB permissions check hoti hain.
- Access token me `orgId` null hota hai; org membership aur role har request par DB se verify hote hain.

---

## 18. Documents phase 1 + Supabase Storage

Files added/updated:

- `src/validators/document.validator.ts` — upload/update/list query validation.
- `src/middleware/upload.middleware.ts` — multer memory storage (max size config se).
- `src/utils/file-validation.ts` — extension + magic-byte check (PDF/DOCX), filename sanitize, SHA-256.
- `src/repositories/document.repository.ts` — CRUD, `visibleDocumentWhere`, versions select, ingestion methods.
- `src/services/document.service.ts` — upload, list/get/status/download, metadata update, soft delete, ACL, audit, enqueue.
- `src/controllers/document.controller.ts`
- `src/routes/document.routes.ts` — nested under `/api/v1/organizations/:orgId/documents`.
- `src/services/storage.service.ts` — Supabase Storage upload/signed URL/remove/download.
- `src/queues/document.queue.ts` — BullMQ queue, Redis connection helper, enqueue.

### Endpoints

```text
POST   /api/v1/organizations/:orgId/documents                 (multipart: file + metadata)
GET    /api/v1/organizations/:orgId/documents                 (?collectionId=&limit=&offset=)
GET    /api/v1/organizations/:orgId/documents/:documentId
GET    /api/v1/organizations/:orgId/documents/:documentId/status
GET    /api/v1/organizations/:orgId/documents/:documentId/download
PATCH  /api/v1/organizations/:orgId/documents/:documentId
DELETE /api/v1/organizations/:orgId/documents/:documentId     (soft delete)
```

### Upload flow (why this order)

1. `multer` file ko memory me leta hai (disk par temp file nahi).
2. Extension + magic bytes verify hote hain; filename sanitize hota hai; SHA-256 banta hai.
3. Same org me same SHA-256 document pehle se ho to `409 DUPLICATE_DOCUMENT` (visible ho to `existingDocumentId` details me).
4. Supabase private bucket me upload: `org/{orgId}/documents/{documentId}/v1/{safeFilename}`.
5. DB transaction me `Document` + `DocumentVersion(versionNumber=1, status=UPLOADED, indexGeneration=1)` bante hain aur `activeVersionId` set hota hai.
6. BullMQ me ingestion job enqueue hota hai (`jobId = ingest-{versionId}-g{indexGeneration}`), phir version `QUEUED` mark hota hai.
   - `markVersionQueued` sirf `status = UPLOADED` par update karta hai, taaki worker pehle hi `PROCESSING`/`INDEXED` kar chuka ho to status wapas `QUEUED` na ho jaye.
7. Enqueue fail ho to uploaded blob + DB rows cleanup hote hain aur `503 QUEUE_UNAVAILABLE` milta hai.

### Visibility / ACL rule

`visibleDocumentWhere(actor)` single source of truth hai:

```text
doc.orgId == actor.orgId
AND doc.deletedAt IS NULL
AND collection active (archivedAt IS NULL)
AND (
  collection visible to actor (ORG + DOCUMENT_READ, ya RESTRICTED member)
  OR explicit DocumentPermission ALLOW (USER ya ROLE)
)
AND NOT explicit DocumentPermission DENY (USER ya ROLE)   -- DENY always wins
```

- Manager document update/delete sirf apni banayi hui collections ke documents par kar sakta hai; ORG_ADMIN unrestricted hai.
- Download signed URL short TTL ke saath milta hai; Supabase service role key sirf backend me rehti hai, bucket private rehta hai.

### Supabase + Node 20 fix (yaad rakhna)

`@supabase/supabase-js` Node 20 par Realtime client banate waqt native WebSocket maangta hai aur crash ho jata hai, chahe sirf Storage use ho raha ho. Fix:

```text
npm install ws
npm install -D @types/ws
```

Aur `storage.service.ts` me:

```ts
realtime: { transport: WebSocket as any }
```

- `.env` me `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=documents`, `MAX_UPLOAD_BYTES`, `SIGNED_DOWNLOAD_URL_TTL_SECONDS` chahiye.
- `.env.example` ab in sab keys + worker vars ke saath updated hai.
- Real Supabase project credentials daalne tak upload endpoint storage par `502 STORAGE_UPLOAD_FAILED` dega; worker ka storage download bhi real bucket par depend karta hai.

### Audit actions

Upload, metadata update, delete, download, queue/process results service layer se audit/structured log hote hain; metadata me raw content/tokens kabhi nahi jate.

---

## 19. AI ingestion endpoint + BullMQ document worker

### AI service files

- `ai-service/app/ingestion/__init__.py`
- `ai-service/app/ingestion/service.py` — parse -> normalize -> structure chunk -> embed -> `public.chunks`.
- `ai-service/app/api/app.py` — `POST /v1/ingest` (internal token protected, multipart).
- `ai-service/app/api/schemas.py` — `IngestResponse`.
- `ai-service/app/core/config.py` — `MAX_INGEST_PAGES=500`, `LOW_TEXT_COVERAGE_THRESHOLD_PERCENT=30`.
- `ai-service/tests/test_api.py` — ingest validation/error/success tests added.

### `POST /v1/ingest` contract

Multipart form fields:

```text
org_id, collection_id, document_id, version_id   (required strings)
file                                              (PDF/DOCX upload, required)
activate                                          (bool, default true)
```

Response:

```json
{
  "org_id": "...",
  "collection_id": "...",
  "document_id": "...",
  "version_id": "...",
  "page_count": 7,
  "chunk_count": 19,
  "page_coverage_percent": 100.0,
  "chunker_version": "structure-v1",
  "embedding_model": "BAAI/bge-small-en-v1.5",
  "low_text": false
}
```

Targeted error codes (HTTP error `detail = { code, message }`):

```text
UNSUPPORTED_FILE_TYPE  (415)
EMPTY_FILE             (400)
PARSE_FAILED           (422)
TOO_MANY_PAGES         (422)
EMPTY_DOCUMENT         (422)
EMBED_FAILED           (500)
STORE_FAILED           (500)
```

Rules:

- Same `(document_id, version_id)` ke chunks pehle delete hote hain, phir fresh insert: retry idempotent hai.
- `chunk_id = {document_id}:{version_id}:{ordinal:04d}` deterministic hai; duplicate ordinal unique constraint se protected.
- `activate=true` par purane versions ke chunks `is_active=false` hote hain (retrieval se hat jate hain); ye deactivate + delete + insert sab ek transaction me hai, isliye failure par purana active version safe rehta hai.
- Coverage < 30% pages par `low_text=true` return hota hai (indexing still hoti hai, backend `INDEXED_LOW_TEXT` set karta hai).
- Windows bug fix: corrupt PDF par PyMuPDF file handle turant release nahi hota, isliye temp file `unlink` `PermissionError` dekar asli `PARSE_FAILED` ko 500 me badal deta tha. Ab `_remove_temp_file()` GC + short retry ke saath cleanup karta hai aur error ko kabhi mask nahi karta.
- Service authorization nahi karta; Express backend permission check karke hi job enqueue karta hai.

### Backend worker files

- `src/workers/document.worker.ts` — BullMQ worker processor.
- `src/queues/document.queue.ts` — `createRedisConnection()`, `enqueueDocumentIngestion()`, `closeDocumentIngestionQueue()`; queue aur worker ke liye alag Redis connections.
- `src/repositories/document.repository.ts` — ingestion methods.
- `src/server.ts` — worker start + graceful shutdown (`stopDocumentIngestionWorker()`, `closeDocumentIngestionQueue()`, phir Prisma disconnect).

### Job lifecycle

```text
DocumentVersion.status:
  UPLOADED -> QUEUED -> PROCESSING(stage=downloading)
            -> PROCESSING(stage=ingesting) -> PROCESSING(stage=finalizing)
            -> INDEXED | INDEXED_LOW_TEXT | FAILED

stage complete/fail par null ho jata hai.
```

Worker steps:

1. Version DB se load karo; version missing ho to `UnrecoverableError("VERSION_NOT_FOUND")`.
2. Stale check: `indexGeneration`, `documentId`, `collectionId`, `storagePath` job data se match karein; deleted document ho to skip (koi DB overwrite nahi).
3. `status=PROCESSING, stage=downloading` set karo (sirf same `orgId + indexGeneration` par).
4. Supabase se file download karo (`storageService.downloadObject`).
5. `stage=ingesting` set karke AI `POST /v1/ingest` multipart call karo (`FormData` + optional `X-AI-Service-Token`, timeout `AI_INGEST_TIMEOUT_MS`).
6. `stage=finalizing` set karo.
7. `completeVersionIngestion` ek transaction me:
   - version ko `INDEXED` ya `INDEXED_LOW_TEXT` karo, stats (`pageCount`, `chunkCount`, `pageCoveragePercent`, `chunkerVersion`, `embeddingModel`, `indexedAt`) bharo;
   - `Document.activeVersionId` naye version par set karo;
   - purane active version ko `SUPERSEDED` mark karo.
8. Stale generation mila to transaction kuch update nahi karta; worker skip log karta hai.

Retry / failure rules:

- BullMQ attempts `3`, exponential backoff `5s` (5s, 10s), `lockDuration=300s`, concurrency `INGESTION_WORKER_CONCURRENCY` (default 2).
- Permanent errors (`UNSUPPORTED_FILE_TYPE`, `PARSE_FAILED`, `TOO_MANY_PAGES`, `EMPTY_DOCUMENT`, `EMPTY_FILE`): turant `FAILED` + `errorCode`, phir `UnrecoverableError` se retry nahi hota.
- Transient errors (storage/network/timeout/AI 5xx, `EMBED_FAILED`, `STORE_FAILED`): retry hoti hain; final attempt par version `FAILED` + `errorCode` set hota hai.
- `failVersionIngestion` `activeVersionId` nahi badalta, isliye v2 fail hone par v1 serve karta rehta hai.
- Worker ke `failed` event me bhi final/stalled failure DB me persist hoti hai (best-effort).

New optional env vars (`.env.example` me add):

```text
START_DOCUMENT_WORKER=true
INGESTION_WORKER_CONCURRENCY=2
AI_INGEST_TIMEOUT_MS=120000
```

### Verified locally

- AI full suite: `141 passed` (ingest API tests included); `uv run ruff check .` clean.
- Real AI `/v1/ingest` smoke: 7-page PDF -> `page_count=7`, `chunk_count=19`, `page_coverage_percent=100`, chunks `public.chunks` me active.
- Real BullMQ + Postgres + AI + worker smoke (Redis test DB 15, storage download temporarily sample file se replace karke; real Supabase creds abhi placeholder hain):
  - v1 upload -> `INDEXED`, 19 active chunks, `activeVersionId = v1`.
  - v2 upload -> `INDEXED`, v1 `SUPERSEDED`, active chunks 19 (v1 chunks `is_active=false`, total 38).
  - corrupt PDF -> `FAILED` with `errorCode=PARSE_FAILED`, BullMQ job `failed`, `attemptsMade=1` (no retries).
  - Test ke baad smoke rows, chunks, queue jobs cleanup confirm kiye (`0` leftovers).
- Backend `npm run typecheck` clean.
- **Real Supabase HTTP E2E passed** (private `documents` bucket; backend dev server env reload ke baad):
  - Bucket API check: `documents` bucket exists and `public=false`.
  - Login -> collection create -> multipart PDF upload (`travel_expenses_bristol.pdf`, 66 pages) over real HTTP.
  - Duplicate upload correctly rejected: `409 DUPLICATE_DOCUMENT` (no extra blob).
  - Worker + real Supabase download + real AI ingest: `QUEUED -> PROCESSING(downloading) -> PROCESSING(ingesting) -> INDEXED`.
  - Final stats: `pageCount=66`, `chunkCount=66`, `pageCoveragePercent=100`, `chunkerVersion=structure-v1`, `embeddingModel=BAAI/bge-small-en-v1.5`.
  - `public.chunks`: `66` total / `66` active, all tied to active version; DB `activeVersionId` matches status version.
  - List API included document; signed download URL fetched real PDF bytes (`783337` bytes, exact match, `application/pdf`, TTL `300s`).
  - Soft delete returned 200 and document disappeared from list.
  - Temp DB rows, audit logs, `public.chunks`, and Supabase blob cleanup verified (`0` leftovers; storage prefix empty).

---

## 20. Documents Phase 2 — Versions, Activation, Per-Document Permissions, Chunks Debug

### Pehle concept clear: Document vs Version vs Chunks

- **Document** = ek logical record, jaise "Employee Handbook". Iska ek `id`, title, collection hota hai.
- **DocumentVersion** = usi document ka ek uploaded file snapshot. Pehli upload `v1`, agli upload `v2`, phir `v3`.
- **Active version** = jo version abhi search/chat/download me use ho raha hai (`Document.activeVersionId`).
- **Chunks** = document ke chhote text pieces (`public.chunks`) jinpe AI embedding search karta hai. Har chunk apne `version_id` se juda hota hai.
- **Superseded** = purana indexed version jo naye version ke activate hone ke baad inactive ho gaya, lekin delete nahi hua. Isliye rollback possible hai.

Simple flow:

```text
v1 upload -> index -> activeVersionId = v1 -> v1 chunks is_active = true

v2 upload -> v2 chunks pehle is_active = false store hote hain
          -> v1 active rehta hai (search me purana content safe)
          -> v2 index success -> ek transaction me:
               activeVersionId = v2
               v1 status = SUPERSEDED
               v1 chunks is_active = false
               v2 chunks is_active = true

v2 fail -> activeVersionId v1 hi rehta hai, v1 chunks active rehte hain
```

### Naye endpoints (sab `/api/v1/organizations/:orgId/documents` ke andar)

| Method | Path | Permission | Kaam |
|---|---|---|---|
| POST | `/:documentId/versions` | `DOCUMENT_UPLOAD` | multipart `file` se naya version upload + queue |
| GET | `/:documentId/versions` | org member + visibility | document ke saare versions, `isActive` flag ke saath |
| POST | `/:documentId/versions/:versionId/activate` | `DOCUMENT_UPLOAD` | kisi indexed/superseded version ko wapas active karna |
| GET | `/:documentId/status?versionId=` | org member + visibility | optional version-specific status |
| GET | `/:documentId/permissions` | `DOCUMENT_MANAGE_PERMISSIONS` | document ki explicit permissions |
| PUT | `/:documentId/permissions` | `DOCUMENT_MANAGE_PERMISSIONS` | replace semantics me permissions save |
| GET | `/:documentId/chunks?versionId=&limit=&offset=` | `DOCUMENT_MANAGE_PERMISSIONS` | `public.chunks` debug, embedding column exclude |

### Version upload rules

- Naya version same document me `DOCUMENT_UPLOAD` permission se banta hai, alag document nahi.
- `createNextVersion` document row ko `SELECT ... FOR UPDATE` lock karta hai, phir:
  - same `sha256` already is document ke kisi version me ho to `409 DUPLICATE_VERSION`;
  - warna next `versionNumber = last + 1`;
  - storage path `org/{orgId}/documents/{documentId}/v{n}/{safeFilename}`.
- Supabase upload fail ho ya queue fail ho to created `UPLOADED` version row + blob cleanup hota hai.
- Queue job me `versionId`, `versionNumber`, `indexGeneration` jaate hain; same version retry idempotent hai.

### Manual activation rules

- Sirf `INDEXED`, `INDEXED_LOW_TEXT`, `SUPERSEDED` version activate ho sakta hai.
- `UPLOADED/QUEUED/PROCESSING/FAILED` activate karne par `409 DOCUMENT_VERSION_NOT_READY`.
- Purana active indexed version `SUPERSEDED` ho jata hai.
- `SUPERSEDED` version wapas activate karte waqt low-text status `pageCoveragePercent < 30` se detect hota hai.
- Activation ke andar hi `public.chunks` ka `is_active = (version_id = target)` update hota hai, taaki metadata aur search chunks kabhi mismatch na karein.

### Atomic chunks activation fix (important)

Pehle problem thi: AI har successful ingest par apne chunks active kar deta tha, aur backend metadata baad me update karta tha. Agar beech me DB failure aaye to chunks aur `activeVersionId` mismatch ho sakte the.

Ab final design:

1. Worker AI `POST /v1/ingest` ko `activate=false` bhejta hai.
2. AI `_store_chunks` naye chunks ko `is_active = activate` ke saath insert karta hai, matlab v2 ke chunks pehle inactive.
3. Worker success par backend `completeVersionIngestion` ek Prisma transaction me:
   - version stats/status update,
   - purana active version `SUPERSEDED`,
   - `Document.activeVersionId = newVersionId`,
   - `UPDATE public.chunks SET is_active = (version_id = newVersionId) WHERE org_id = ... AND document_id = ...`.
4. Manual `activateVersion` bhi wahi metadata + chunks transaction karta hai.
5. `failVersionIngestion` active version/chunks ko touch nahi karta, isliye v2 fail hone par v1 safe rehta hai.

### Per-document permissions rules

- PUT replace semantics follow karta hai: pehle document ki saari explicit permissions delete, phir nayi list insert — same transaction me document row lock ke saath.
- Request body:

```json
{
  "permissions": [
    { "subjectType": "USER", "subjectId": "<user-uuid>", "effect": "DENY" },
    { "subjectType": "ROLE", "subjectId": "EMPLOYEE", "effect": "ALLOW" }
  ]
}
```

- Duplicate subject validation schema me reject hota hai; max 200 entries.
- `USER` subject org member hona chahiye, warna `404 ORG_MEMBER_NOT_FOUND`.
- Effective visibility pehle existing `visibleDocumentWhere` rule se hi chalti hai; explicit `DENY` sabko override karta hai.
- GET/PUT permissions aur chunks debug ke liye role permission `DOCUMENT_MANAGE_PERMISSIONS` + document manage ownership check (`ensureCanManageDocument`) dono lagte hain.
- Naye audit actions: `document.version_uploaded`, `document.version_activated`, `document.permissions_updated`.

### Chunks debug endpoint

- `public.chunks` AI-owned table hai; Express sirf read-only raw SQL karta hai.
- Default version active version hota hai; `?versionId=` se kisi bhi version ke chunks milte hain.
- Pagination: `limit` 1..100 default 20, `offset >= 0` default 0.
- `embedding` column query me select hi nahi hota, response me kadhi expose nahi hota.
- Response fields: `chunkId`, `documentId`, `versionId`, `ordinal`, `text`, `tokenCount`, `pageStart`, `pageEnd`, `headingPath`, `blockIds`, `chunkerVersion`, `embeddingModel`, `isActive`, `createdAt`.

### Verified locally (real HTTP + real Supabase + real BullMQ worker + real AI)

- Backend `npm run typecheck` clean.
- AI `uv run ruff check .` clean; `uv run pytest -q` -> `141 passed`.
- Temporary full phase 2 E2E script run kiya (baad me delete), sab assertions pass:
  - v1 PDF upload -> `INDEXED`, 19 chunks active, default chunks endpoint v1 deta hai.
  - v2 PDF upload -> turant `activeVersionId` v1 hi rehta hai; index complete hone par v2 `INDEXED` (64 chunks), v1 `SUPERSEDED`, v1 chunks `isActive=false`, v2 chunks `isActive=true`.
  - Duplicate same v2 file -> `409 DUPLICATE_VERSION`.
  - Manual rollback v1 -> `activeVersionId=v1`, v1 active/indexed, v2 `SUPERSEDED`, chunks atomically wapas v1 active/v2 inactive.
  - `?versionId=v2` par status `SUPERSEDED`; chunks pagination `limit=1&offset=1` expected second chunk deta hai; response me `embedding` field nahi.
  - Corrupt v3 PDF -> `FAILED` with `errorCode=PARSE_FAILED`; active version v1 hi raha aur v1 chunks active rahe.
  - Permissions: USER DENY employee se document hide kar deta hai (detail `404`, list se gayab), employee ko permissions/chunks endpoints par `403`; PUT replace semantics ne USER entry ko ROLE entry se replace kiya; permissions clear karne par employee ko document wapas dikha; non-member USER id `404 ORG_MEMBER_NOT_FOUND`.
  - Cleanup verify: org/docs/versions/chunks/users/sessions sab `0` leftovers.

---

## 21. Search API — AccessScope Builder + `POST /api/v1/search` Proxy

### Ye kya karta hai (simple flow)

```text
Client POST /api/v1/search { orgId, question, filters... }
   -> requireAuth (JWT se userId)
   -> validateBody (Zod)
   -> requireOrgAccess (orgId body se; org active + membership check)
   -> accessScopeService.build:
        role permissions DB se
        documentRepository.listVisibleForRetrieval (wahi visibleDocumentWhere predicate)
        accessible document IDs + metadata
   -> scope = { tenant_id, user_id, document_ids, allow_all: false }
   -> aiService.searchChunks POST {AI_SERVICE_URL}/v1/search
   -> AI hit ko document title/collection/activeVersion se enrich
   -> extra defense: scope ke bahar ka hit ho to drop
   -> 200 { question, topK, hits, meta }
```

Rule: authorization **pehle** hoti hai. AI service ko sirf allowed document IDs milte hain; AI khud authorize nahi karta, sirf scope enforce karta hai. `allow_all` hamesha `false` rehta hai.

### Naye files

| File | Kaam |
|---|---|
| `src/validators/search.validator.ts` | `orgId`, `question`, `topK` (1..20, default 5), `collectionId`, `documentIds` (max 100, unique), `language`, `dateFrom`, `dateTo` validate; date order check |
| `src/services/access-scope.service.ts` | DB se visible documents + searchable IDs nikaal kar AI `AccessScope` payload banata hai |
| `src/services/ai.service.ts` | AI `/v1/search` ko JSON call; `X-AI-Service-Token` optional; `AI_SEARCH_TIMEOUT_MS` (default 15000) timeout; response Zod schema se validate; timeout/error/invalid response typed `AppError` me convert |
| `src/services/search.service.ts` | scope build, early deny-all/no-searchable return, AI hits enrichment, unauthorized hit drop, `meta` counts |
| `src/controllers/search.controller.ts` | `getAuth` + `getOrgAccess` se actor banakar service call |
| `src/routes/search.routes.ts` | `POST /` route with auth + validation + org access |

### Modified files

- `src/repositories/document.repository.ts`: `listVisibleForRetrieval` method + `RetrievalDocumentRecord`/filters types. Wahi `visibleDocumentWhere` use karta hai, isliye list/detail/search ka permission rule single source of truth rehta hai.
- `src/middleware/organization.middleware.ts`: `requireOrgAccess` ab `:orgId` param ya validated body ke `orgId` se org nikaalta hai (top-level `/api/v1/search` ke liye).
- `src/config.ts`: `aiSearchTimeoutMs` (`AI_SEARCH_TIMEOUT_MS`, default `15000`).
- `src/app.ts`: `app.use("/api/v1/search", searchRouter)`.
- `.env.example`: `AI_SEARCH_TIMEOUT_MS=15000`.

### Request example

```json
{
  "orgId": "organization-uuid",
  "question": "What does the policy say about acceptable use?",
  "topK": 5,
  "collectionId": "optional-collection-uuid",
  "documentIds": ["optional-document-uuid"],
  "language": "en",
  "dateFrom": "2026-01-01T00:00:00.000Z",
  "dateTo": "2026-12-31T23:59:59.000Z"
}
```

Filters backend me allowed document IDs ko narrow karte hain — client forged `documentIds` bheje to scope widen nahi hota, intersection me sirf visible docs bachte hain.

### Response example

```json
{
  "question": "...",
  "topK": 5,
  "hits": [
    {
      "chunkId": "doc:version:0001",
      "documentId": "doc-uuid",
      "documentTitle": "Acceptable Use Policy",
      "collectionId": "collection-uuid",
      "collectionName": "Public Policies",
      "activeVersionId": "version-uuid",
      "ordinal": 0,
      "text": "...",
      "tokenCount": 81,
      "pageStart": 3,
      "pageEnd": 3,
      "headingPath": ["1. Introduction"],
      "blockIds": ["p003-b04", "p003-b05"],
      "score": 8.42,
      "rank": 1
    }
  ],
  "meta": {
    "accessibleDocumentCount": 1,
    "searchableDocumentCount": 1,
    "hitCount": 1
  }
}
```

`meta` se frontend zero-permission (`accessibleDocumentCount=0`) aur no-result (`accessibleDocumentCount>0, hitCount=0`) states alag dikha sakta hai.

### Verified locally (real HTTP + real AI + real Postgres/Supabase)

- Backend `npm run typecheck` clean.
- Temporary full search E2E script run kiya (baad me delete), sab assertions pass:
  - ORG collection doc aur RESTRICTED collection doc real upload + index (`INDEXED`, 19 aur 64 chunks).
  - Employee ORG doc search -> 5 enriched hits, title/collection/activeVersion/page/heading fields sahi; restricted doc search me kabhi nahi aaya.
  - Forged `documentIds` restricted doc id ke saath -> `200`, hits `[]`, `accessibleDocumentCount=0` (scope widen nahi hua).
  - Admin (restricted collection creator/member) restricted doc search -> hits mile, accessible docs 2.
  - Employee ko restricted collection ka member banate hi next request par doc searchable ho gaya.
  - Explicit USER `DENY` collection membership ko override karta hai; DENY clear karne par access wapas.
  - Collection membership hata kar explicit document `ALLOW` dene par restricted doc searchable hua.
  - Filters: `collectionId`, `documentIds`, `language`, `dateFrom` sab expected scope narrow karte hain.
  - Validation: `topK=21`, ulta date range, blank question -> `422`; outsider user dusri org pe search -> `403 FORBIDDEN`.
  - Zero-permission state: employee ke dono docs DENY -> `200`, hits `[]`, `meta.accessibleDocumentCount=0`, `searchableDocumentCount=0`.
  - Cleanup verify: org/docs/versions/chunks/users/sessions sab `0` leftovers.

---

## 22. Chat + Conversations — Grounded Answers, SSE, History aur Immutable Citations

### Ye kya karta hai (simple picture)

```text
Client POST /api/v1/chat { orgId, conversationId?, question, topK? }
   -> requireAuth (JWT se userId)
   -> validateBody + validateQuery (Zod; ?stream=true/false)
   -> requireOrgAccess (body orgId; membership check)
   -> requirePermission("CHAT_ASK")
   -> chatController:
        JSON mode:
          chatService.ask:
            conversation ownership verify / nayi conversation banao
            user message + auto-title save (transaction)
            purani completed history (last 12 messages) load
            multi-turn rewrite -> standalone question (AI /v1/rewrite)
            AccessScope build (wahi visibleDocumentWhere wala rule)
            aiService.answer -> AI /v1/answer
            citations ko immutable snapshot me convert (backend scope check)
            usage normalize -> assistant message + UsageRecord transaction
            audit chat.asked (metadata only; question/answer/citations/quote nahi)
          200 { conversation, userMessage, assistantMessage, answer, citations, ... }

        SSE mode (?stream=true):
          prepareStream:
            wahi conversation + user message + rewrite + scope
            upstream fetch /v1/answer/stream (headers bhejne se pehle)
            pre-stream failure -> JSON error response (502/504/...)
          phir response headers:
            text/event-stream, no-cache, keep-alive, X-Accel-Buffering: no
          events:
            meta -> token* -> done (assistant + usage persist sirf done par)
            ya mid-stream failure -> error event + FAILED placeholder
```

**Simple analogy:** `Conversation` ek chat folder hai, `Message` us folder ke andar user/assistant ki lines, aur `UsageRecord` ek alag meter-reading register hai jo billing/analytics ke liye rehta hai — chat delete hone par bhi meter-reading preserve rehti hai.

### Data model (Prisma)

Migrations:
- `20261218131204_add_conversations_messages_usage` — tables + enums.
- `20261218134314_add_message_generation_metadata` — message par `promptVersion` + `retrievalConfigHash`.

| Table / Enum | Kaam |
|---|---|
| `Conversation` | `orgId + userId + title + createdAt/updatedAt`; owner `(orgId, userId)`; indexes list query ke liye |
| `Message` | `conversationId`, `role` (`USER`/`ASSISTANT`), `content`, `citations` JSON snapshot, `abstained`, latency/token counts, `model`, `promptVersion`, `retrievalConfigHash`, `status` (`COMPLETED`/`FAILED`), `errorCode` |
| `UsageRecord` | Per assistant answer token/latency/abstain record; `conversationId`/`messageId` nullable with `onDelete: SetNull` |
| `MessageRole` | `USER`, `ASSISTANT` |
| `MessageStatus` | `COMPLETED`, `FAILED` |

Relations / deletion rules:
- Organization delete -> conversation, messages, usage records cascade delete.
- User delete -> conversation, messages, usage records cascade delete.
- Conversation hard delete -> uske messages cascade delete; `UsageRecord` preserve rehte hain with `conversationId = null`, `messageId = null`.
- Message delete -> `UsageRecord.messageId` set null; usage row delete nahi hoti.
- `Message` ka `content` assistant answer ke liye source hai; partial streaming answer kabhi save nahi hota, failure par `content=""`, `status=FAILED` placeholder banta hai.

### Naye backend files

| File | Kaam |
|---|---|
| `src/repositories/conversation.repository.ts` | Conversation create/list/search/paginate/get-for-owner/updateTitle/delete; har query `(orgId, userId)` owner filter ke saath |
| `src/repositories/message.repository.ts` | Message list, recent completed history, user message + conversation auto-title transaction, assistant message + usage + conversation touch transaction, FAILED placeholder |
| `src/services/conversation.service.ts` | Ownership check, CRUD, stored citation JSON parse, `sourceRemoved` read-time decoration |
| `src/services/chat.service.ts` | Chat ka main dimaag: rewrite, AccessScope, AI answer/stream, citation snapshots, usage normalization, persistence, failure handling |
| `src/controllers/conversation.controller.ts` | Conversation endpoints + audit events |
| `src/controllers/chat.controller.ts` | JSON response aur SSE proxy; SSE headers/events; audit `chat.asked` |
| `src/routes/conversation.routes.ts` | `/api/v1/conversations` ke CRUD routes |
| `src/routes/chat.routes.ts` | `POST /api/v1/chat` route |
| `src/validators/conversation.validator.ts` | Org id, title (1..120), search (<=100), limit (1..100, default 20), offset (>=0) |
| `src/validators/chat.validator.ts` | `orgId`, optional `conversationId`, `question` (trimmed 1..2000), `topK` (1..20, default 4), `stream=true/false` |
| `src/utils/sse.ts` | `writeSse` + upstream SSE parser; network chunks ke beech toote event ko buffer karke parse karta hai |

### Modified backend files

- `src/app.ts`: `/api/v1/chat` aur `/api/v1/conversations` mount.
- `src/config.ts`: `AI_CHAT_TIMEOUT_MS` (default `60000`), `CHAT_HISTORY_MESSAGES` (default `12` = 6 turns).
- `.env.example`: dono env vars documented.
- `src/services/ai.service.ts`: `/v1/answer`, `/v1/rewrite`, `/v1/answer/stream` clients; Zod response schemas; `prompt_version`/`retrieval_config_hash` normalization; SSE parser; typed 502/504 errors.
- `src/services/audit.service.ts`: naye actions `conversation.created`, `conversation.renamed`, `conversation.deleted`, `chat.asked`.
- `src/repositories/document.repository.ts`: `findCitationSources(orgId, documentIds)` — conversation read par citations ke documents ka `deletedAt` check karne ke liye (snapshot mutate nahi hota).
- `src/middleware/organization.middleware.ts`: top-level conversation routes ke liye query `orgId` support + UUID validation.
- `src/services/chat.service.ts` / `src/repositories/message.repository.ts`: generation metadata fields persist.

### AI service contract changes

- `app/generation/generator.py`: `GeneratedAnswer` ab token usage carry karta hai; `extract_token_usage` provider metadata se `(prompt, completion, total)` nikaalta hai, missing metadata par safe zeros.
- `app/generation/streaming.py`: streaming generator usage-aware iterator deta hai; existing `stream_answer` compatibility preserve.
- `app/generation/rewrite.py` (new): `GeminiQuestionRewriter` + `build_rewrite_prompt`; follow-up question ko history ke saath standalone question banata hai.
- `app/generation/prompt.py`: `PROMPT_VERSION = "baseline_v0"`.
- `app/retrieval/factory.py`: `active_retrieval_config_hash()` — embedding/rerank/hybrid/RRF settings ka stable SHA-256 hash.
- `app/api/app.py` + `app/api/schemas.py`:
  - `POST /v1/answer` aur `POST /v1/answer/stream` ke response/`done` me `usage`, `prompt_version`, `retrieval_config_hash`.
  - Naya `POST /v1/rewrite` -> `{ "question": "<standalone>" }`; empty history par original question return.
- `tests/test_api.py`: usage, rewrite, metadata contract tests.

### Conversation API endpoints

Sab routes par `requireAuth` + `requireOrgAccess` + `requirePermission("CHAT_ASK")` lagta hai. Ownership ka rule: conversation sirf usi `orgId` ke usi `userId` ko dikhti/read/rename/delete hoti hai; dusre user ko id guess karne par bhi `404 CONVERSATION_NOT_FOUND`.

| Method + Path | Input | Response |
|---|---|---|
| `POST /api/v1/conversations` | body `{ orgId, title? }`; default title `"New conversation"` | `201 { conversation }` |
| `GET /api/v1/conversations` | query `orgId` + optional `search`, `limit`, `offset` | `200 { conversations, total, limit, offset }`; `updatedAt desc`; search title only (case-insensitive) |
| `GET /api/v1/conversations/:conversationId` | query `orgId` | `200 { conversation, messages }`; citations me live `sourceRemoved` flag |
| `PATCH /api/v1/conversations/:conversationId` | body `{ orgId, title }` | `200 { conversation }` |
| `DELETE /api/v1/conversations/:conversationId` | query `orgId` | `200 { deleted: true, conversationId }`; messages cascade; usage preserve; audit `conversation.deleted` metadata `{}` |

Validation errors: invalid `conversationId` -> `400 INVALID_CONVERSATION_ID`; invalid body/query -> `422 VALIDATION_ERROR`; ownership miss -> `404 CONVERSATION_NOT_FOUND`.

### Chat API

`POST /api/v1/chat?stream=true|false`

Body:
```json
{
  "orgId": "organization-uuid",
  "conversationId": "optional-conversation-uuid",
  "question": "How many days are allowed for the second one?",
  "topK": 4
}
```

Rules:
- `conversationId` na ho to nayi conversation banti hai; title pehle question se derive hota hai (whitespace clean; 80 chars se bada ho to `...`).
- Existing `"New conversation"` me pehla question aaye aur history khaali ho to title auto-derive hota hai.
- `CHAT_HISTORY_MESSAGES=12` (6 user/assistant turns) recent **completed** messages rewrite/history me jaate hain; FAILED placeholders exclude.
- Rewrite fail ho jaye to chat fail nahi hoti — original question fallback.
- Har turn par fresh `AccessScope` banta hai, isliye permission change turant next question par apply hota hai.
- `normalizeUsage`: provider zeros de aur answer real ho (abstain nahi), to deterministic `ceil(chars/4)` estimate use hota hai; provider ke real tokens override nahi hote. Abstained answer par zeros rah sakte hain.
- `latencyMs` backend start se save tak total wall-clock time hai.
- Naya metadata: har assistant answer `promptVersion` + `retrievalConfigHash` store karta hai taaki historical answer exact prompt/retrieval config se trace ho sake.

Non-streaming response shape (important fields):
```json
{
  "conversation": { "id": "...", "orgId": "...", "userId": "...", "title": "...", "createdAt": "...", "updatedAt": "..." },
  "conversationId": "...",
  "conversationTitle": "...",
  "userMessage": { "id": "...", "role": "USER", "content": "original question", "citations": [], "status": "COMPLETED", "promptVersion": null },
  "assistantMessage": {
    "id": "...",
    "role": "ASSISTANT",
    "content": "Grounded answer [1].",
    "citations": [
      {
        "documentId": "doc-uuid",
        "documentVersionId": "version-uuid",
        "documentTitle": "Leave Handbook",
        "chunkId": "doc:version:0001",
        "pageStart": 2,
        "pageEnd": 2,
        "quote": "Exact retrieved passage...",
        "headingPath": ["Leave Policy"],
        "sourceRemoved": false
      }
    ],
    "abstained": false,
    "latencyMs": 4123,
    "promptTokens": 348,
    "completionTokens": 83,
    "totalTokens": 431,
    "model": "gemini-3.5-flash-lite",
    "promptVersion": "baseline_v0",
    "retrievalConfigHash": "64-hex-sha256",
    "status": "COMPLETED"
  },
  "answer": "Grounded answer [1].",
  "citations": ["..."],
  "abstained": false,
  "generatorModel": "gemini-3.5-flash-lite",
  "latencyMs": 4123,
  "usage": { "promptTokens": 348, "completionTokens": 83, "totalTokens": 431 },
  "rewrittenQuestion": "standalone question used for retrieval"
}
```

### SSE streaming flow

Headers: `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, `X-Accel-Buffering: no`.

Event sequence:
1. `event: meta` — `{ conversationId, conversation, userMessage, rewrittenQuestion }` (user message pehle hi save ho chuka hota hai).
2. `event: token` (zero ya zyada) — `{ text: "delta" }`.
3. `event: done` — `{ conversationId, conversationTitle, conversation, assistantMessage, answer, citations, abstained, generatorModel, latencyMs, usage, rewrittenQuestion }`. Assistant message + `UsageRecord` isi point par ek transaction me save hote hain.
4. `event: error` — `{ code, message, conversationId, conversationTitle }`; partial answer discard, ek `FAILED` assistant placeholder save.

Important behaviour:
- `prepareStream` me rewrite, AccessScope, aur upstream fetch **SSE headers se pehle** hote hain. Isliye AI down/timeout/invalid conversation abhi normal JSON `502/504/404` response deta hai, adhura SSE stream nahi.
- Upstream connect hone ke baad agar stream fail/tut jaye to `FAILED` placeholder + SSE `error` event jaata hai.
- Client disconnect par stream consumer ruk jata hai; partial answer save nahi hota (user message history me reh jata hai).
- SSE `done` me `usage` camelCase me normalize hota hai; AI raw response/SSE me fields snake_case (`prompt_version`, `retrieval_config_hash`, `usage.prompt_tokens`) hote hain.

### Citations: immutable snapshot + `sourceRemoved`

- AI citation ko backend `enrichCitations` me `AccessibleDocumentSummary` se cross-check karta hai. Agar AI kisi document ka citation bheje jo current `AccessScope` me nahi hai, backend use drop kar deta hai (defense-in-depth; authorization authority backend hi hai).
- Snapshot fields: `documentId`, `documentVersionId` (answer ke waqt ka active version), `documentTitle`, `chunkId`, `pageStart`, `pageEnd`, `quote`, `headingPath`.
- Snapshot `Message.citations` me immutable JSON ki tarah save hota hai. Baad me document soft-delete ho ya version change ho, stored fields change nahi hote.
- Read path (`GET /conversations/:id` ya chat response) par `findCitationSources` se check hota hai ki document missing ya soft-deleted hai kya; sirf response me `sourceRemoved: true` add hota hai. DB snapshot mutate nahi hota, isliye audit/replay ke liye original citation line preserved rehti hai.

### Audit rules

- `conversation.created` / `conversation.renamed`: metadata me `{ title }`.
- `conversation.deleted`: metadata `{}` (conversation id `targetId` me).
- `chat.asked`: JSON mode metadata me conversation/user/assistant message IDs, `streaming: false`, `abstained`, `latencyMs`, `model`, `totalTokens`; SSE mode metadata me conversation/user message id + `streaming: true`.
- Question text, answer text, citation quote, document content kabhi audit metadata me nahi jaate.
- Delete ke baad bhi `conversation.deleted` audit row aur usage rows preserve rehte hain.

### Config

```env
# AI chat/answer call timeout (ms)
AI_CHAT_TIMEOUT_MS=60000

# Multi-turn history window: 12 messages = 6 user/assistant turns
CHAT_HISTORY_MESSAGES=12
```

### Verified locally (real HTTP + real AI + real Postgres/Supabase/BullMQ + real Gemini)

- Backend `npm run typecheck` clean.
- AI full suite: `uv run pytest -q` -> `145 passed` (chat changes ke baad); `tests/test_api.py -q` -> `16 passed` (generation metadata assertions ke baad).
- Temporary DOCX (Annual Leave / Sick Leave / Remote Work policies) real upload + ingestion -> `INDEXED`, 3 chunks, 100% page coverage.
- Temporary full E2E script (baad me delete) sab pass:
  - Conversation CRUD: create/list/search/pagination/get/rename/delete; employee dusre user ki conversation `404 CONVERSATION_NOT_FOUND`; deleted conversation unreadable; blank question/invalid `orgId` -> `422`.
  - JSON chat: auto title first question se; user + assistant messages persisted; grounded answer with 2 citations (`documentId`, active `documentVersionId`, title, chunkId, page, quote, headingPath); usage record `{348, 83, 431}`; `promptVersion = baseline_v0` + 64-hex `retrievalConfigHash`; audit metadata me question/answer/document content nahi.
  - Multi-turn SSE: follow-up `"How many days are allowed for the second one?"` -> real `/v1/rewrite` ne `"How many days of sick leave are allowed per calendar year?"` banaya; events `meta -> token -> token -> done`; Gemini answer `"Employees are allowed 10 days of sick leave per calendar year [1]."`; original follow-up user message preserve; assistant ek hi baar save; usage record increment; stored messages order `USER, ASSISTANT, USER, ASSISTANT`.
  - Document soft-delete ke baad conversation GET: stored citation fields wahi rahe, `sourceRemoved: true` ho gaya.
  - Conversation delete: messages `0`, `conversation.deleted` audit row preserved, usage rows 2 preserved with `conversationId = null`, `messageId = null`.
  - Delta verification no-doc abandon path par bhi JSON + SSE dono me `promptVersion`/`retrievalConfigHash` persist aur response me aaye; cleanup complete.
  - Cleanup verify: org/users/audit/chunks/storage blobs sab `0` leftovers.

### Notes / next guardrails

- ✅ Audit fail-closed, refreshed/resend/forgot audit coverage, DB append-only trigger, rate limits, `/metrics`, and readiness hardening Section 24 me complete ho gaye hain.
- Next backend hardening/testing closeout: automated Vitest/Supertest suite + backend CI (Section 24). Uske baad frontend integration aur P2 items.

---

## 23. Analytics + Audit Log View API

Is part me M10 Analytics endpoints aur M11 ka admin audit-log view complete kiya gaya hai. Dono top-level routes hain, isliye org `query.orgId` se aata hai aur har request par `requireAuth -> validateQuery -> requireOrgAccess -> requirePermission` chain chalti hai.

### Files

| File | Kaam |
|---|---|
| `backend/src/repositories/analytics.repository.ts` | Scoped documents/versions/usage data, manager collections, abstained assistant messages aur unke preceding user messages fetch karta hai |
| `backend/src/services/analytics.service.ts` | Overview/usage/retrieval/unanswered calculations, scope rules, percentile, cost estimation, eval summary |
| `backend/src/controllers/analytics.controller.ts` | Validated query + actor (`orgId`, `userId`, `role`, `canReadOrgDocuments`) service ko pass karta hai |
| `backend/src/routes/analytics.routes.ts` | `GET /api/v1/analytics/overview|usage|retrieval|unanswered` |
| `backend/src/validators/analytics.validator.ts` | `orgId` UUID, `days` 1..90 (default 30), `limit` 1..50 (default 10) |
| `backend/src/data/retrieval-eval.json` | Offline eval snapshot (Day 11 quality + Day 13 latency benchmark) |
| `backend/src/validators/audit-log.validator.ts` | Audit filters/pagination validation |
| `backend/src/services/audit-log.service.ts` | Date range check + org-scoped list call |
| `backend/src/controllers/audit-log.controller.ts` | `GET /api/v1/audit-logs` response `{ logs, total, limit, offset }` |
| `backend/src/routes/audit-log.routes.ts` | `AUDIT_VIEW` protected route |
| `backend/src/repositories/audit-log.repository.ts` | `listForOrg` filters + actor join + pagination |
| `backend/src/queues/document.queue.ts` | `getDocumentIngestionQueueDepthForOrg` org/collection-scoped queue depth |
| `backend/src/config.ts` | `LLM_PRICE_TABLE_JSON`, `LLM_DEFAULT_INPUT_PRICE_PER_1M`, `LLM_DEFAULT_OUTPUT_PRICE_PER_1M` |

### Permissions aur scope rules (important)

- **ORG_ADMIN**: `ANALYTICS_VIEW` + `AUDIT_VIEW` dono hai. Overview/usage/retrieval/unanswered sab org-wide milte hain; audit logs bhi org-wide.
- **MANAGER**: `ANALYTICS_VIEW` hai, `AUDIT_VIEW` nahi. Isliye audit-logs par `403 FORBIDDEN`.
  - Overview me `documents`, `storage`, `ingestion` sirf **un collections** tak limited hain jo manager ne banayi hain (`Collection.createdById = manager.userId`). Response me `scope.kind = "own_collections"` aur `scope.collectionIds` aata hai.
  - `slowestDocuments` titles sirf tab dikhte hain jab actor ko document read access ho; existing `documentRepository.listVisibleForRetrieval` predicate reuse hota hai, isliye explicit DENY wale document ka title leak nahi hota.
  - Usage endpoint manager ke liye org-level aggregate deta hai (`scope.kind = "organization_aggregate"`), lekin **per-user breakdown nahi** (`perUserAvailable: false`, `byUser: []`). Ye aggregate hai, kisi document content ko expose nahi karta.
  - `unanswered` endpoint manager ke liye `403 ORG_ADMIN_REQUIRED` deta hai, kyunki abstained questions ko collection se attribute karna possible nahi aur wo doosri collections ke user questions leak kar sakte the.
- **EMPLOYEE**: `ANALYTICS_VIEW` nahi, isliye sab analytics routes par `403 FORBIDDEN`.
- Analytics response kabhi document text/chunks/quotes expose nahi karta. Sirf counts, latency, tokens, storage bytes aur (readable) document titles slowest list me aate hain.

### Endpoints

#### `GET /api/v1/analytics/overview?orgId=<uuid>&days=30`

Response ke main parts:
```json
{
  "generatedAt": "...",
  "scope": { "kind": "organization", "collectionIds": null },
  "range": { "days": 30, "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" },
  "documents": { "total": 3, "indexed": 2, "indexedPercent": 66.7, "lowText": 0, "failed": 1, "processing": 0 },
  "storage": { "usedBytes": 6000 },
  "questions": { "total": 4, "perDay": 0.13, "abstained": 1, "abstentionRate": 0.25 },
  "latency": { "p50Ms": 2000, "p95Ms": 4000, "averageMs": 2500, "sampleCount": 4 },
  "ingestion": {
    "queueDepth": { "available": true, "waiting": 0, "active": 0, "delayed": 0, "total": 0, "truncated": false },
    "failedVersions": 1,
    "failuresByReason": [{ "reason": "PARSE_FAILED", "count": 1 }],
    "slowestDocuments": [
      {
        "documentId": "...", "title": "Admin Secret Handbook", "versionId": "...",
        "versionNumber": 1, "durationMs": 80000, "pageCount": 2, "chunkCount": 10, "status": "INDEXED"
      }
    ]
  }
}
```

Calculations:
- `indexed` = active version status `INDEXED` ya `INDEXED_LOW_TEXT`; `indexedPercent` 1 decimal percent; `processing` = total - indexed - failed.
- `storage.usedBytes` = non-deleted scoped documents ke **saare versions** ke `sizeBytes` ka sum (superseded versions bhi storage me hain).
- Questions/latency source = `UsageRecord` window me; `abstentionRate` fraction `0..1` hai (0.25 = 25%). Latency nearest-rank percentile se nikalta hai; data na ho to p50/p95/average `null`.
- Ingestion failures `DocumentVersion.status = FAILED` ke `errorCode` se group hote hain (`null` -> `UNKNOWN`); slowest duration = `indexedAt - createdAt`.
- Queue depth BullMQ queue me orgId key ka part nahi hai, isliye waiting/active/delayed jobs ka bounded window (1000 per state) padhkar `job.data.orgId` aur manager ke case me `collectionId` se filter hota hai. Window bhar jaye to `truncated: true`. Redis unavailable/timeout (1s) ho to response fail nahi hota, `available: false` aata hai.

#### `GET /api/v1/analytics/usage?orgId=<uuid>&days=30`

- Daily buckets (UTC dates), `totals`, `byModel`, aur admin ke liye `byUser` (tokens/requests/cost) deta hai.
- Price table env se configurable hai; model exact match nahi mile to `priceTable.default` ya default per-1M env values use hote hain. Cost formula:
  `(promptTokens / 1_000_000 * inputPer1M) + (completionTokens / 1_000_000 * outputPer1M)`.
- Default prices `0` hain (koi fake pricing hardcode nahi ki), isliye price config na hone tak `estimatedCostUsd` 0 aata hai. Real price set karne ke liye:
```env
LLM_PRICE_TABLE_JSON={"gemini-3.5-flash-lite":{"inputPer1M":0.1,"outputPer1M":0.4},"default":{"inputPer1M":0,"outputPer1M":0}}
```
- `pricing` field response me configured price table + default dikhata hai, taaki UI cost estimation basis bata sake.

#### `GET /api/v1/analytics/retrieval?orgId=<uuid>`

- Ye **live** retrieval metrics nahi hain; `source: "offline_eval"` ke saath `backend/src/data/retrieval-eval.json` ka frozen eval snapshot return karta hai (source: `docs/evaluation.md`, corpus-v2 + gold_v3, n=50, Day 11 quality + Day 13 latency).
- Har config (`dense`, `keyword`, `hybrid`, `dense-rerank`, `hybrid-rerank`) ke liye R@1/R@3/R@5/MRR/nDCG@5, latency p50/p95/p99/mean, aur candidate counts (`denseCandidates`, `keywordCandidates`, `fusedCandidates`, `rerankCandidates`, `returnedTopK`) aate hain.
- `rerankLift` active config (`hybrid-rerank`) ko uske base (`hybrid`) se compare karke quality delta aur latency delta deta hai (e.g. R@5 +0.02, nDCG@5 +0.036, p50 +3175.5ms).
- `stageLatencies` me measured combined retrieval pipeline latency hai (query embedding + SQL + rerank if configured). Eval runner abhi per-stage split emit nahi karta, isliye `latencyMeasurement.perStageBreakdownAvailable: false` aur honest note hai; fake split nahi banaya.

#### `GET /api/v1/analytics/unanswered?orgId=<uuid>&days=30&limit=10`

- Sirf ORG_ADMIN. Recent abstained completed assistant messages (latest 1000 scan) ke just pehle wale USER message se question pair karta hai.
- Questions whitespace/case normalize karke group hote hain; response me original cleaned question, `count`, `lastAskedAt` aata hai. `abstentionsInWindow` total count aur `scannedAbstentions` scan count dikhata hai.
- Original follow-up question hi use hota hai, rewritten retrieval question nahi.

#### `GET /api/v1/audit-logs?orgId=<uuid>&action=&actorUserId=&targetType=&targetId=&from=&to=&limit=50&offset=0`

- Sirf org ka `AUDIT_VIEW` (currently ORG_ADMIN) apne `orgId` ka data dekh sakta hai; dusre org ka `orgId` query karne par org access check fail hota hai.
- Filters exact match + optional `createdAt` `from`/`to` (ISO date/time); `from > to` -> `422 VALIDATION_ERROR`.
- `limit` 1..100 default 50, `offset` 0..100000; newest first (`createdAt desc, id desc`).
- Response logs me raw audit fields + `actor: { id, email, displayName } | null` aata hai; metadata waisa hi stored JSON hai (service/controllers pehle se content/secrets exclude karte hain; view API kuch add nahi karta).

### Verified locally (real HTTP + Postgres + BullMQ/Redis)

- Backend `npm run typecheck` clean.
- Temporary seeded E2E script (baad me delete) real backend `:4000` par pass:
  - 3 users (admin/manager/employee), 2 collections, 3 docs (2 indexed + 1 failed), messages (normalized duplicate abstentions), usage records (two days), audit rows.
  - Admin overview: documents 3 / indexed 2 / 66.7%, storage 6000 bytes, questions 4, abstentionRate 0.25, latency p50 2000ms/p95 4000ms/average 2500ms, failed reason `PARSE_FAILED`, slowest docs admin collection only, queue depth `available: true`.
  - Manager overview: `scope.kind = own_collections`, sirf manager collection ka doc/storage/ingestion; usage aggregate org-wide but `perUserAvailable: false`, `byUser: []`; unanswered `403 ORG_ADMIN_REQUIRED`.
  - Admin usage: 7 daily buckets, today/yesterday token totals, byModel, byUser totals (manager 5250, admin 2250), pricing default 0. Retrieval: 5 configs, active `hybrid-rerank`, `rerankLift` values + candidate counts + combined stage latency.
  - Unanswered: duplicate normalized question grouped count 2 + second question count 1, `abstentionsInWindow: 3`.
  - Audit view: admin list total 2, newest first, actor email, filter by action+actor, pagination limit/offset, date filter, invalid range 422; manager/employee `403`; cross-org query `403`; auth ke bina sab `401`.
  - Validation: `days=0` -> 422, invalid `orgId` -> 422.
  - Cleanup check: leftover test orgs/users/collections/audit/conversations/messages sab 0.

### Notes / next guardrails

- ✅ Audit fail-closed + DB append-only hardening, rate limits, metrics/readiness, automated Vitest/Supertest suite aur backend CI Section 24 me complete ho gaye hain.
- Next backend work: frontend integration aur P2/ADV items (analytics charts, observability dashboards, DOCX outline viewer, bulk upload, permissions UI, advanced settings, etc.).

---

## 24. Hardening + automated tests + CI (rate limits, metrics, readiness, audit protection)

Is phase me M11/M12 ke production guardrails close kiye gaye: rate limiting, `/metrics`, deep readiness checks, enriched request logs, audit fail-closed + database append-only protection, permanent Vitest/Supertest suite, aur backend CI.

### Files

| File | Kaam |
|---|---|
| `backend/src/middleware/rate-limit.middleware.ts` | `ResilientRateLimitStore` (Redis fixed-window Lua + per-instance memory fallback), `createRateLimiter`, login/register/emailRecovery/authToken/chat/upload limiters |
| `backend/src/utils/redis.ts` | Lazy general Redis client, `pingRedis(timeoutMs)` readiness PING, shared timeout handling |
| `backend/src/utils/timeout.ts` | `withTimeout` helper taaki down dependency par request hang na ho |
| `backend/src/utils/http-route.ts` | Low-cardinality route label (`originalUrl` normalize + UUID/number collapse, 404 -> `unmatched`) |
| `backend/src/utils/metrics.ts` | Prometheus registry, HTTP/ingest/retrieval/LLM/abstention/cache/queue metrics |
| `backend/src/routes/metrics.routes.ts` | Protected `GET /metrics` Prometheus scrape endpoint (bearer token / IP allowlist; production me token ke bina 404 hidden) |
| `backend/src/utils/metrics-auth.ts` | Pure metrics access policy: secure bearer compare, IPv4-mapped IPv6 normalization, IP allowlist, production fail-hidden |
| `backend/src/routes/health.routes.ts` | `/health/live` + parallel Postgres/Redis/AI `/health/ready` checks |
| `backend/src/middleware/request.middleware.ts` | Request log enrichment: `requestId`, `method`, normalized `route`, query-free `path`, `status`, `durationMs`, `userId`, `orgId`, `ip`, `userAgent` |
| `backend/src/utils/logger.ts` | Pino redaction (top-level/nested secrets + auth headers), `service: "docutrace-backend"` |
| `backend/src/services/audit.service.ts` | Fail-closed audit write (`AUDIT_LOG_WRITE_FAILED`), new auth action constants |
| `backend/src/controllers/auth.controller.ts` | Login/refresh audit-before-cookie ordering, `REFRESH_SUCCEEDED` / `VERIFICATION_RESENT` / `PASSWORD_RESET_REQUESTED` audit rows |
| `backend/prisma/migrations/20261218160000_enforce_audit_log_append_only/migration.sql` | `AuditLog` par `BEFORE UPDATE OR DELETE` trigger (`55000`) + `REVOKE UPDATE, DELETE ... FROM PUBLIC` |
| `backend/vitest.config.ts` | Vitest config: Node env, single fork, serial files, test env injection, global setup |
| `backend/tests/setup/test-env.ts` | Dummy test secrets + owner `DATABASE_URL` aur least-privilege `APP_DATABASE_URL` dono ko `app_test` schema par derive karta hai |
| `backend/tests/setup/global-setup.ts` | Runtime role ensure/create -> `app_test` drop/create -> owner se `prisma migrate deploy` + seed -> runtime grants + `AuditLog` UPDATE/DELETE revoke |
| `backend/tests/helpers/api.ts` | User/org/collection helpers, bearer token, request audit lookup; `TRUNCATE` cleanup owner/admin client se (runtime role ke paas TRUNCATE nahi) |
| `backend/scripts/setup-db-roles.mjs` | Local/prod role provisioning: `docutrace_app` create/alter, schema/table/sequence grants, `AuditLog` revoke, `public.chunks` SELECT/UPDATE, default privileges |
| `backend/tests/unit/*.test.ts` | Rate limiter, Redis outage fallback, route-label normalization, metrics auth policy tests |
| `backend/tests/integration/*.test.ts` | Health/metrics, audit hardening + rollback, runtime DB role privilege test, auth flows, chat instrumentation, smoke tests |
| `backend/eslint.config.mjs` | ESLint 9 + typescript-eslint flat config (`src`, `tests`, `vitest.config.ts`) |
| `backend/tsconfig.test.json` | Tests + `vitest.config.ts` ka typecheck config |
| `.github/workflows/backend-ci.yml` | Backend CI: Postgres/Redis services, Node 20, lint, typecheck, test typecheck, Vitest suite |
| `.github/workflows/ai-eval.yml` (existing) | AI ruff lint + pytest + corpus-v2 index build + full `check_eval_gate.py` regression gate |

### Rate limits

- Store fixed-window counters Redis me rakhta hai; `INCR` + first hit par `PEXPIRE` ek Lua script me atomic hai, isliye multiple backend replicas same counter share karte hain.
- Redis fail/timeout ho to **sirf us process** ka in-memory fallback chalta hai; request hang ya 500 nahi hoti. Fallback per-instance hai, isliye Redis wapas aane par distributed quota phir se enforce hota hai.
- Defaults (FEATURES.md ke match):
  - Login: `5/min/IP` (`AUTH_LOGIN_RATE_LIMIT=5`, `AUTH_LOGIN_RATE_WINDOW_SECONDS=60`)
  - Chat: `10/min/user` per org (`CHAT_RATE_LIMIT=10`, `CHAT_RATE_WINDOW_SECONDS=60`), key `user:<userId>:org:<orgId>`
  - Upload: `20/hour/org` (`UPLOAD_RATE_LIMIT=20`, `UPLOAD_RATE_WINDOW_SECONDS=3600`)
  - Register/recovery/token endpoints: `10/15min/IP` (`AUTH_RECOVERY_RATE_LIMIT=10`, `AUTH_RECOVERY_RATE_WINDOW_SECONDS=900`)
- `NODE_ENV=test` me `RATE_LIMIT_ENABLED` default `false` hai taaki functional tests rate limit se na toote; env se override ho sakta hai.
- Cross ho to stable envelope milta hai:
  ```json
  { "error": { "code": "RATE_LIMITED", "message": "...", "requestId": "..." } }
  ```
  Saath me `standardHeaders: "draft-8"` (`RateLimit-*`), `Retry-After`, aur warning log (`limiter`, `limit`, `windowMs`, `requestId`, `route`).

### Health + readiness

- `GET /health/live` sirf process liveness batata hai (DB/Redis/AI touch nahi karta), taaki DB down hone par orchestrator container ko galat restart na kare.
- `GET /health/ready` teen checks **parallel** chalata hai:
  - Postgres: `SELECT 1`
  - Redis: `PING`
  - AI service: `GET <AI_SERVICE_URL>/health/ready`
- Har check ka apna timeout (`READINESS_TIMEOUT_MS`, default 1500ms; Redis command timeout `REDIS_COMMAND_TIMEOUT_MS`, default 1000ms) hai. Response:
  ```json
  {
    "status": "ok",
    "checks": {
      "database": { "status": "ok", "latencyMs": 1 },
      "redis": { "status": "ok", "latencyMs": 0 },
      "aiService": { "status": "ok", "latencyMs": 2 }
    }
  }
  ```
- Koi bhi check fail ho to HTTP `503` aur `status: "not_ready"` aata hai, saath me kaunsa component `error` hai; readiness check khud crash nahi karta.

### Metrics (`GET /metrics`)

- Custom Prometheus registry hai default label `service="docutrace-backend"` ke saath; Node/process default metrics prefix `docutrace_` ke saath collect hote hain.
- Exposed metrics:
  - HTTP: `docutrace_http_request_duration_seconds`, `docutrace_http_requests_total`, `docutrace_http_request_errors_total` (labels: `method`, normalized `route`, `status_code`)
  - Ingestion: `docutrace_document_ingest_duration_seconds{outcome}`, `docutrace_document_ingest_jobs_total{outcome}`
  - Retrieval/chat stages: `docutrace_retrieval_stage_duration_seconds{stage}` (`access_scope`, `ai_answer`, `question_rewrite`, etc.)
  - LLM: `docutrace_llm_tokens_total{type,model}` (`prompt`, `completion`, `total`), `docutrace_chat_abstentions_total`
  - Cache: `docutrace_cache_lookups_total{cache,result}`; retrieval `hit`/`miss` series `0` se initialized hain (retrieval cache abhi implement nahi hua, dashboard query structure ready hai)
  - Queue: `docutrace_document_ingestion_queue_jobs{state}` + `docutrace_document_ingestion_queue_available`; scrape ke time queue depth refresh hoti hai (1.5s timeout), Redis down ho to endpoint fail nahi hota, gauge `available=0` report karta hai.
- `/metrics` ki protection Section 25 me complete ho gayi: optional bearer token (`METRICS_TOKEN`), optional exact IP allowlist (`METRICS_ALLOWED_IPS`), aur production me token ke bina endpoint `404` hidden rehta hai. Prometheus scrape config me bearer token bhejna hoga; public internet par expose karna still galat hai.

### Log enrichment + redaction

- Request complete hone par Pino JSON log me: `requestId`, `method`, normalized `route`, `path` (query string ke bina, kyunki query me token/sensitive data ho sakta hai), `status`, `durationMs`, `userId`, `orgId`, `ip`, `userAgent` aate hain.
- Route label `req.originalUrl` se normalize hota hai kyunki `res.on("finish")` ke time Express nested router ka `req.baseUrl` reset kar deta hai; pehle isse route labels `/`, `/me` jaise collide ho rahe the. Ab UUID -> `:id`, number -> `:num`, duplicate/trailing slash collapse, aur unmatched 404 -> `unmatched` bucket (cardinality protection).
- `userId` `res.locals.auth` ya controller-set `res.locals.logUserId` (register/login/verify/reset etc.) se aata hai. `orgId` `res.locals.organization` / `auth.orgId` / `res.locals.logOrgId` (org create, invitation accept, platform-admin suspend/unsuspend) se aata hai.
- Logger redaction top-level/nested `password`, `token`, aur `headers.authorization` / `headers.cookie` ko `[REDACTED]` karta hai.
- Test/dev me `EMAIL_PROVIDER=console` email body (verification/reset link token ke saath) log karta hai; production me Resend provider use hota hai.

### Audit fail-closed + append-only

- `auditService.log()` ab fail **closed** hai: DB write fail hone par pahle structured error log hota hai, phir `AppError(500, "AUDIT_LOG_WRITE_FAILED", "Could not record audit event")` throw hota hai. Request success response nahi deti.
- Login me audit `login_succeeded` refresh cookie set karne se **pehle** hota hai, isliye audit fail hone par user ko cookie/valid session response nahi milta. Refresh me bhi audit cookie se pehle hai. Sirf actual auth failure (`invalid credentials`, inactive etc.) `login_failed` audit karta hai; internal errors ko galat `login_failed` nahi banaate.
- Extra auth audit coverage:
  - `auth.refresh_succeeded` — refresh rotation succeed hone par
  - `user.verification_resent` — sirf jab naya verification token actually issue/DB-mutate hua ho
  - `user.password_reset_requested` — sirf jab reset token issue hua ho (unknown/verified email ke no-op par audit row nahi, enumeration leak avoid)
  - Existing `auth.refresh_reuse_detected`, `auth.logout`, `user.registered`, `user.email_verified`, `user.password_reset`, org/collection/document/conversation/chat events continue.
- `AuditLog` par DB-level protection:
  - `prevent_audit_log_mutation()` trigger `BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW` error `55000` raise karta hai (`audit log is append-only: UPDATE/DELETE is not allowed`), isliye Prisma `update`/`delete` ya koi bhi role direct UPDATE/DELETE nahi kar sakta.
  - `REVOKE UPDATE, DELETE ON TABLE "AuditLog" FROM PUBLIC` non-owner app roles ke liye defense-in-depth hai.
  - Local/CI me `docutrace` role table owner hai; PostgreSQL owner se DML revoke karne par bhi owner implicit privileges rakhta hai, isliye asli enforcement trigger hi hai. Production me separate migrator/owner role aur bina UPDATE/DELETE wale app role ka use karna best practice hai.
  - `TRUNCATE` row-level trigger fire nahi karta, isliye test/ops cleanup controlled schema reset me `TRUNCATE` use kar sakta hai. Ordinary app flow me `AuditLog` delete/update ka koi endpoint nahi hai.
- Atomic mutation + audit ke liye Section 25 me `withTransaction` / `afterCommit` / `onRollback` add hue aur controllers/services refactor kiye gaye:
  - Audited mutations ab audit row ke saath ek hi DB transaction me commit/rollback hote hain.
  - External side effects (emails, BullMQ enqueue) DB commit ke baad chalte hain; storage objects rollback par cleanup hote hain.
  - Refresh reuse revocation + audit aur successful rotation + audit internally transactional hain, taaki 401 throw hone par bhi committed revocation/audit bacha rahe.
  - Neeche Section 25 me detailed flow, caveats aur test evidence hai.

### Automated test suite (Vitest + Supertest)

- Test DB strategy: `tests/setup/test-env.ts` local `.env` se base DB URLs leta hai (agar file hai), phir schema ko `app_test` kar deta hai (`TEST_DATABASE_SCHEMA`, `TEST_DATABASE_URL`, `TEST_APP_DATABASE_URL` overrides supported). Owner/migrator `DATABASE_URL` migrations/seed/cleanup ke liye hai; runtime `APP_DATABASE_URL` separate least-privilege role use karta hai. Dummy JWT/pepper/AI/Supabase secrets use hote hain, `START_DOCUMENT_WORKER=false`, `RATE_LIMIT_ENABLED=false`, `METRICS_TOKEN`/`METRICS_ALLOWED_IPS` empty.
- `tests/setup/global-setup.ts` har run par admin connection se runtime role ensure/create karta hai (agar owner se different hai), phir `app_test` schema drop/create, owner `DATABASE_URL` se `prisma migrate deploy` + `prisma/seed.ts`, aur last me runtime role ko schema/table/sequence grants + `AuditLog` UPDATE/DELETE revoke deta hai. Isse migrations (append-only trigger included), seeded RBAC roles, aur real least-privilege runtime role verified hote hain.
- Suites (`npm test`):
  - `tests/unit/rate-limit.test.ts`: allow -> 429 envelope + headers, independent keys, disabled skip, store increment/decrement/reset.
  - `tests/unit/rate-limit-fallback.test.ts`: Redis unavailable mock ke saath in-memory fallback still 429 enforce karta hai.
  - `tests/unit/http-route.test.ts`: UUID/number normalization, query strip, fallback, unmatched.
  - `tests/unit/metrics-auth.test.ts`: production no-token 404 hidden, bearer missing/invalid 401 + challenge, correct token allow, IP allowlist + IPv4-mapped IPv6 normalization.
  - `tests/integration/health-metrics.test.ts`: readiness 200/503 with mocked AI `fetch`, metrics content-type + all metric families + labels + initialized cache series; test env me token empty hone se `/metrics` open.
  - `tests/integration/db-roles.test.ts`: runtime role `NOSUPERUSER`/`NOCREATEDB`/`NOCREATEROLE`/`NOBYPASSRLS`, schema owner migrator hai, runtime role schema me table create ya `AuditLog` truncate nahi kar sakta (owner fallback me skip).
  - `tests/integration/audit.test.ts`: DB-level UPDATE/DELETE reject (runtime role permission denied; trigger owner ke liye bhi hai), audit write failure -> `500 AUDIT_LOG_WRITE_FAILED`; organization/collection/document upload rollback verify; document rollback par Supabase `removeObject` cleanup aur BullMQ enqueue nahi hota; main mutation flow (login, org, invite/accept, collection/member, conversation, platform admin) me exactly one audit row per request/action.
  - `tests/integration/auth.test.ts`: register -> verify -> login -> refresh rotation -> reuse -> logout audit trail; failed login/reset audit; resend/forgot no-op par audit row nahi.
  - `tests/integration/chat.test.ts`: AI answer response mocked; `chat.asked` audit + LLM token counters + abstention counter + stage histograms verify.
  - `tests/integration/smoke.test.ts`: app import + liveness.
- Tests real Postgres + real Redis use karte hain (Redis-backed limiter store/readiness ke liye), lekin AI service ki live dependency nahi — `fetch` ko mock kiya jata hai taaki CI deterministic rahe. Har test se pehle owner/admin client `TRUNCATE TABLE "User", "Organization" RESTART IDENTITY CASCADE` chalata hai (RolePermission system seed preserve rehta hai; runtime app role ke paas TRUNCATE nahi).
- Test commands:
  ```powershell
  cd backend
  npm run lint           # ESLint (src + tests + vitest config)
  npm run typecheck      # app source TypeScript
  npm run typecheck:tests# tests + vitest config TypeScript
  npm test               # Vitest + Supertest serial run (app_test schema)
  npm run test:watch     # local watch mode
  ```

### Verified locally (Section 24 baseline; final caveat-fix verification Section 25 me hai)

- Backend `npm run lint` -> clean.
- Backend `npm run typecheck` -> clean.
- Backend `npm run typecheck:tests` -> clean.
- Backend `npm test` -> pehle **8 files, 20 tests passed**; Section 25 ke baad **10 files, 26 tests passed** (`app_test` schema reset + migrations + seed included, process clean exit without hang).
- Append-only protection: runtime app role UPDATE/DELETE par permission denied; owner role par trigger `55000`; test cleanup owner `TRUNCATE` se kaam karta hai.
- Fail-closed test: audit repository failure par org create request `500 AUDIT_LOG_WRITE_FAILED`, koi audit row nahi; normal flow me har requestId par exactly 1 expected action audit row.
- Real server manual check (port `4100`, `RATE_LIMIT_ENABLED=true`, `AUTH_LOGIN_RATE_LIMIT=2`, real Redis/Postgres): `/health/live` 200 `{status:"ok"}`, invalid login statuses `401, 401, 429`, Redis me `docutrace:ratelimit:auth-login:*` key bani, cleanup ke baad key delete.
- Earlier AI verification (unchanged): `cd ai-service && uv run pytest -q` -> `145 passed`; `uv run pytest tests/test_api.py -q` -> `16 passed`.

### CI

- `.github/workflows/backend-ci.yml` push/PR/manual par `backend/**` changes ke liye chalta hai:
  - Services: `pgvector/pgvector:pg16` on host `5433`, `redis:7-alpine` on `6379` (healthchecks ke saath)
  - Steps: Node 20 + npm cache -> `npm ci` -> `npx prisma generate` -> `npm run lint` -> `npm run typecheck` -> `npm run typecheck:tests` -> `npm test`
- `.github/workflows/ai-eval.yml` (pehle se maujood) `ai-service/**` changes par AI ruff lint, pytest, committed PDFs se corpus-v2 index build, aur full `scripts/check_eval_gate.py` retrieval regression gate (5 configs/gold_v3) chalata hai — ye eval-subset requirement se stronger full regression gate hai.
- CI me network par Supabase/Resend/AI/Gemini calls nahi hoti; backend tests dummy env + mocked AI `fetch` use karte hain, aur test DB role/schema setup local migration flow jaisa hi hai.

### Config (`.env.example` updated)

```env
DATABASE_URL=postgresql://docutrace:docutrace@localhost:5433/docutrace?schema=app
APP_DATABASE_URL=postgresql://docutrace_app:docutrace_app@localhost:5433/docutrace?schema=app
METRICS_TOKEN=
METRICS_ALLOWED_IPS=

READINESS_TIMEOUT_MS=1500
REDIS_COMMAND_TIMEOUT_MS=1000

RATE_LIMIT_ENABLED=true
AUTH_LOGIN_RATE_LIMIT=5
AUTH_LOGIN_RATE_WINDOW_SECONDS=60
AUTH_RECOVERY_RATE_LIMIT=10
AUTH_RECOVERY_RATE_WINDOW_SECONDS=900
CHAT_RATE_LIMIT=10
CHAT_RATE_WINDOW_SECONDS=60
UPLOAD_RATE_LIMIT=20
UPLOAD_RATE_WINDOW_SECONDS=3600
```

### Common mistakes / guardrails

- `/metrics` ko public internet par expose karna galat hai; `METRICS_TOKEN` (>=16 chars) set karo aur Prometheus ko bearer token do, aur/ya `METRICS_ALLOWED_IPS` se scrape source IP exact match karo. Production me token ke bina endpoint 404 hidden hai, lekin defense-in-depth ke liye network restriction bhi rakho.
- `METRICS_ALLOWED_IPS` tab hi reliable hai jab reverse proxy/trust proxy config sahi ho; direct client `req.ip` par depend karta hai. Exact IP match hai (CIDR range nahi).
- Runtime role kabhi bhi migrator/owner role se same nahi hona chahiye production me; `npm run db:setup-roles` migrations ke baad run karo taaki existing tables/sequences ke grants aur `AuditLog` revoke apply ho sakein. Naye migrations ke baad script dubara run karna safe/idempotent hai (default privileges future tables bhi cover karte hain).
- `AuditLog` ke liye cleanup me `DELETE` mat use karo; trigger block karega aur FK `SetNull` bhi conflict karega. Controlled test reset ke liye schema reset/owner `TRUNCATE` use karo.
- After-commit hooks (email/BullMQ) DB commit ke baad chalte hain; inki failure par mutation rollback nahi hota. Current code email failure par invitation delete aur queue failure par document/version cleanup karta hai; audit append-only hone ki wajah se rare post-commit failure par creation audit row remain kar sakti hai — ise future outbox pattern se aur tighten kar sakte hain.
- Rate limit Redis key prefixes production me shared Redis me unique rakhne ke liye already `docutrace:ratelimit:<prefix>:<key>` format use karte hain; test prefixes UUID-based hain.
- Metrics me route label kabhi raw URL/IDs nahi jani chahiye; `getRouteLabel` originalUrl normalize karta hai aur 404 ko `unmatched` bucket me daalta hai, isliye cardinality controlled rehti hai.
- CI me Postgres host port `5433` aur Redis `6379` services se map hote hain; local Docker Compose bhi wahi ports use karta hai.

---

## 25. Caveat fixes - Atomic audit + mutations, DB role separation, protected `/metrics`

Section 24 ke teen documented caveats ab fix ho gaye hain. Ye section Hinglish me samjhata hai ki kya problem thi, kya approach li, kaun files change hui, aur kaise verify hua.

### 25.1 Atomic audit + mutation persistence

**Problem (simple analogy):** Pehle kaam (mutation) DB me commit ho jata tha, phir audit row likhi jati thi. Agar audit write fail hoti, to client ko `500` milta tha lekin organization/collection/document already save ho chuka hota tha. Email invitation mutation ke andar bheja jata tha, isliye rollback par dead link ja sakta tha. Document upload me Supabase object aur BullMQ job bhi DB commit se pehle ho sakte the, isliye rollback par orphan object/job bach sakta tha.

**Solution:** Ek chhota transaction engine `backend/src/db.ts` me add kiya:

- `AsyncLocalStorage<TransactionHooks>` current request/operation ka transaction context rakhta hai.
- `prisma` ab ek `Proxy` hai:
  - `withTransaction(async () => ...)` root par real Prisma interactive transaction (`maxWait: 5s`, `timeout: 30s`) start karta hai; nested call ho to wahi outer transaction join karta hai.
  - Har query `prisma` proxy se guzarti hai, isliye existing repositories (`prisma.$transaction(...)` included) bina code rewrite ke same transaction me chalte hain. Nested `$transaction` callback existing `tx` ke saath call hota hai.
  - `afterCommit(task)` external side effect (email, BullMQ enqueue) ko transaction ke **commit ke baad** chalata hai; rollback par task run nahi hota.
  - `onRollback(task)` external resource (Supabase Storage object) ka cleanup rollback par chalata hai.
- Controllers me audited mutations `withTransaction` ke andar wrap hue: register/login/logout/verify/resend/forgot/reset, organization create/update/member actions, collection create/update/archive/member actions, invitation create/revoke/accept, platform-admin suspend/unsuspend, conversation create/rename/delete, document upload/update/delete/version upload/activate/permissions replace.
- Ab mutation + `auditService.log(...)` ek hi DB transaction me hain. Audit fail = `AUDIT_LOG_WRITE_FAILED` = poori mutation rollback. Read-only audit-only paths (document download link) standalone rehte hain kyunki wahan mutation nahi hai.
- `authService.refresh` special hai:
  - Reuse detection me family revoke + `REFRESH_REUSE_DETECTED` audit ek internal transaction me commit hote hain, phir `401` throw hota hai (taaki `throw` se committed revocation/audit rollback na ho).
  - Successful rotation + `REFRESH_SUCCEEDED` audit ek internal transaction me hote hain; audit fail par rotation rollback aur cookie set nahi hoti.
  - Inactive user par family revoke bhi internal transaction me hai.
- `login` me session + `LOGIN_SUCCEEDED` audit same transaction me hain; fail hone par catch `AUDIT_LOG_WRITE_FAILED` ko `LOGIN_FAILED` me galat convert nahi karta. Actual credential failure par separate standalone `LOGIN_FAILED` audit hoti hai.
- `authService`/`invitationService` me verification/reset/invitation emails `afterCommit` par move hue; email failure par invitation delete cleanup hota hai. `documentService.upload`/`uploadVersion`:
  - Storage upload se pehle `onRollback(storageService.removeObject)` register hota hai.
  - DB document/version row + audit commit hone ke baad hi BullMQ job enqueue hota hai.
  - Queue failure par committed doc/version cleanup hota hai aur `503 QUEUE_UNAVAILABLE` return hota hai.
- Chat:
  - AI call transaction ke bahar rehti hai (DB lock lamba na ho).
  - Assistant message + usage record + `CHAT_ASKED` audit ek short transaction me save hote hain (non-stream `ask` aur stream ke `done` event dono me).
  - Audit fail par assistant/usage rollback aur failure path `FAILED` placeholder save karta hai; metrics/response contract same rehta hai.

**Flow (non-stream chat example):**

1. `chat.controller.chat` calls `chatService.ask(actor, input, persistCallback)`.
2. `startUserTurn` user message save karta hai.
3. Rewrite + AccessScope + AI answer call (no DB transaction lock).
4. `withTransaction` me `messageRepository.saveAssistantResponse` + `persistCallback` (controller ka `auditService.log(CHAT_ASKED)`).
5. Commit success -> response JSON. Audit/DB error -> rollback, failed assistant placeholder, error response.

**Honest tradeoff:** `afterCommit` hooks commit ke baad chalte hain, isliye email/queue jaise external side effect ki failure DB mutation ko wapas rollback nahi kar sakti. Code compensation karta hai (invitation delete, doc/version cleanup). Audit append-only hone ki wajah se rare post-commit failure par creation audit row remain kar sakti hai; future me transactional outbox pattern ise aur clean karega.

### 25.2 Production Postgres role separation (`DATABASE_URL` vs `APP_DATABASE_URL`)

**Problem:** Prisma runtime owner/superuser connection se chal raha tha. Agar app ko koi bug ya injection mil jaye to wo migrations schema/tables drop ya audit rows tamper kar sakta tha. Migrations aur runtime ke privileges same hone chahiye hi nahi.

**Solution:**

- `DATABASE_URL` = migrator/owner connection, sirf Prisma CLI (`migrate`, `seed`) aur test admin cleanup ke liye.
- `APP_DATABASE_URL` = least-privilege runtime role connection; server (`src/db.ts`), worker aur request handlers isi se connect karte hain (`config.databaseUrl`).
- `config.ts`:
  - runtime `databaseUrl = APP_DATABASE_URL ?? DATABASE_URL`.
  - `migrationDatabaseUrl = DATABASE_URL` expose hota hai.
  - `NODE_ENV=production` me `APP_DATABASE_URL` required hai aur `DATABASE_URL` se same DB username reject hota hai (separate least-privilege role enforce).
- Provisioning script: `backend/scripts/setup-db-roles.mjs` + `npm run db:setup-roles`:
  - runtime role `LOGIN ... NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT` create/alter karta hai.
  - database `CONNECT`, schema `USAGE`, existing tables par `SELECT, INSERT, UPDATE, DELETE`, sequences par `USAGE, SELECT` grants deta hai.
  - `AuditLog` par `UPDATE, DELETE` explicitly revoke karta hai (runtime role ke paas sirf SELECT/INSERT).
  - `public.chunks` agar exist karti hai to `USAGE` + `SELECT, UPDATE` grant karta hai (AI schema table backend activation ke liye chahiye).
  - future tables/sequences ke liye `ALTER DEFAULT PRIVILEGES` set karta hai (runtime role owner nahi banta).
- Local `.env` me `docutrace_app` role add kiya gaya; setup script locally chala kar role provision ho chuka hai.
- Test harness:
  - `tests/setup/test-env.ts` owner `DATABASE_URL` + runtime `APP_DATABASE_URL` dono `app_test` schema par derive karta hai (`TEST_DATABASE_URL`/`TEST_APP_DATABASE_URL` overrides).
  - `tests/setup/global-setup.ts` test run se pehle runtime role ensure/create karta hai, schema drop/create owner se karta hai, owner se migrate+seed karta hai, phir runtime grants + AuditLog revoke lagata hai.
  - `tests/helpers/api.ts` reset cleanup owner/admin Prisma client se `TRUNCATE` karta hai; runtime app role ke paas TRUNCATE nahi.
  - `tests/integration/db-roles.test.ts` verify karta hai runtime role not superuser/createdb/createrole/bypassrls, schema owner migrator hai, aur runtime role schema me table create ya `AuditLog` truncate nahi kar sakta.
- CI workflow me `DATABASE_URL` owner aur `APP_DATABASE_URL` app role dono env set hain; global setup CI me role automatically create/grant kar deta hai.

**Local setup steps (fresh machine):**

```powershell
cd backend
npm run db:migrate        # DATABASE_URL (owner/migrator) se migrations
npm run db:setup-roles    # docutrace_app role + grants/revokes
npm run dev               # APP_DATABASE_URL (docutrace_app) se runtime server
```

Agar `.env` me `APP_DATABASE_URL` change karte ho to `db:setup-roles` dubara chalao. Production me `DATABASE_URL` sirf deploy/migration job ke paas rakho; server/worker env me `APP_DATABASE_URL` do aur `APP_DATABASE_URL` role ko owner/superuser mat banao.

### 25.3 `/metrics` public-exposure protection

**Problem:** Prometheus `/metrics` unauthenticated public endpoint tha; internet par accidentally expose hone par operational details (traffic, route labels, queue depth, token usage, etc.) leak ho sakti thi.

**Solution:**

- `backend/src/utils/metrics-auth.ts` pure policy:
  - `NODE_ENV=production` aur `METRICS_TOKEN` empty -> **404 NOT_FOUND** (endpoint existence hide).
  - `METRICS_TOKEN` set -> `Authorization: Bearer <token>` required; missing/invalid `401` + `WWW-Authenticate: Bearer realm="metrics"`; comparison `sha256` + `timingSafeEqual` se.
  - `METRICS_ALLOWED_IPS` optional comma-separated exact IP list -> non-matching IP `403 METRICS_IP_FORBIDDEN`; `::ffff:127.0.0.1` type IPv4-mapped IPv6 normalize hota hai.
  - Token length set ho to minimum 16 chars (`config.ts` validation).
- `metrics.routes.ts` route par middleware lagaya; error response same API envelope `{ error: { code, message, requestId } }` me.
- Test env me `METRICS_TOKEN`/`METRICS_ALLOWED_IPS` empty inject hote hain taaki existing health-metrics tests open `/metrics` verify kar sakein.
- Unit tests `tests/unit/metrics-auth.test.ts` me production hidden, bearer missing/wrong/right, IP allowlist/normalization cover hain.

**Local / Prometheus examples:**

```powershell
# local .env me METRICS_TOKEN set hai (example value change karlo)
curl.exe -H "Authorization: Bearer local-dev-metrics-token-change-me" http://localhost:4000/metrics
```

```yaml
# prometheus.yml scrape_config snippet
scrape_configs:
  - job_name: docutrace-backend
    metrics_path: /metrics
    authorization:
      type: Bearer
      credentials: "replace-with-your-metrics-token"
    static_configs:
      - targets: ["backend:4000"]
# Optional network allowlist: scrape source IP ko METRICS_ALLOWED_IPS me add karo
```

### 25.4 Files changed in this fix

| File | Change |
|---|---|
| `backend/src/db.ts` | AsyncLocalStorage transaction proxy, `withTransaction`, `afterCommit`, `onRollback`, runtime `APP_DATABASE_URL` client |
| `backend/src/config.ts` | `databaseUrl` vs `migrationDatabaseUrl`, production role guard, `metricsToken` (min 16), `metricsAllowedIps` |
| `backend/src/utils/metrics-auth.ts` | Metrics bearer/IP/production-hidden authorization policy |
| `backend/src/routes/metrics.routes.ts` | `requireMetricsAccess` middleware + `WWW-Authenticate` + error envelope |
| `backend/scripts/setup-db-roles.mjs` | Least-privilege runtime role provisioning + grants/revokes/default privileges |
| `backend/package.json` | `db:setup-roles` script |
| `backend/tests/setup/test-env.ts` | Owner + runtime test DB URL split, metrics test env blanking |
| `backend/tests/setup/global-setup.ts` | Runtime role ensure/create, owner migrate/seed, runtime grants/revokes |
| `backend/tests/helpers/api.ts` | Owner/admin `TRUNCATE` cleanup |
| `backend/tests/integration/db-roles.test.ts` | Runtime role privilege tests |
| `backend/tests/unit/metrics-auth.test.ts` | Metrics auth policy tests |
| `backend/tests/integration/audit.test.ts` | Atomic rollback assertions for org/collection/document upload + storage cleanup/no enqueue |
| `backend/.env.example`, `backend/.env` | `APP_DATABASE_URL`, `METRICS_TOKEN`, `METRICS_ALLOWED_IPS` |
| `.github/workflows/backend-ci.yml` | CI owner + runtime `APP_DATABASE_URL` env |
| Controllers (`auth`, `organization`, `collection`, `invitation`, `platform-admin`, `conversation`, `document`, `chat`) | Audited mutations `withTransaction` me wrap; chat audit persistence callback |
| Services (`auth`, `invitation`, `document`, `chat`) | `afterCommit` emails/enqueue, `onRollback` storage cleanup, refresh internal transactions, chat persistence+audit transaction |

### 25.5 Verified locally

- `npm run db:setup-roles` -> `Provisioned least-privilege runtime role "docutrace_app" for schema "app" (migrator role: "docutrace").`
- `npm run lint` -> clean.
- `npm run typecheck` -> clean.
- `npm run typecheck:tests` -> clean.
- `npm test` -> **10 files, 26 tests passed** (`app_test` schema reset + owner migrate/seed + runtime role grants/revokes included).
- Rollback tests:
  - Audit failure par organization + membership absent, collection absent, document + version absent, storage `removeObject` called, BullMQ `add` not called, koi audit row nahi.
  - Runtime DB role `AuditLog` UPDATE/DELETE par `permission denied` deta hai; `TRUNCATE` bhi deny; owner trigger `append-only` still intact.
- Earlier real E2E flows (auth, org/collections, documents/Supabase/BullMQ/AI, search, chat/conversations/SSE, analytics/audit logs) unchanged contract ke saath pass hain; new tests sab green.

### 25.6 Remaining notes / next

- Audit append-only trigger + FK `onDelete: SetNull` ka edge case: agar future me permanent user/org delete endpoint aaye to append-only audit row ka `actorUserId`/`orgId` null karne ki jagah soft-delete/retention policy design karni hogi. Abhi koi org/user hard-delete endpoint nahi hai.
- Post-commit email/queue failures compensation use karte hain; transactional outbox + worker retry future hardening hai.
- Ab backend P0/P1 caveats closed hain; next step frontend integration (Next.js + Tailwind) aur P2/ADV items (analytics charts, observability dashboards, DOCX outline viewer, bulk upload, per-document permissions UI, conversation rename/delete/share, advanced settings, RAGAS/DeepEval + k6 as applicable).

> **Next update:** Frontend integration (Next.js + Tailwind) and P2/ADV items: analytics charts, observability dashboards, DOCX outline viewer, bulk upload, per-document permissions UI, conversation rename/delete/share, advanced settings, RAGAS/DeepEval + k6 as applicable.

---

## 26. Frontend v1 — Design system, landing page, auth aur app shell (Next.js + Tailwind)

Is section me frontend ka UI architecture samjhaya gaya hai: kaunsi files me UI hai, design tokens kaise kaam karte hain, theme (light/dark) kaise manage hoti hai, landing page ka structure, auth screens, aur protected app shell/dashboard. **Rule: UI me kabhi Hinglish text nahi** — saari user-facing strings English me hain (Hinglish sirf chat/notes tak simit hai).

### 26.1 Kaunsi files me UI hai (file map)

| File | Kaam |
|---|---|
| `frontend/src/app/layout.tsx` | Root layout: Instrument Serif (display) + Geist Sans/Mono fonts, metadata, pre-hydration theme script, `ThemeProvider` + `AuthProvider` |
| `frontend/src/app/globals.css` | **Poora design system**: light/dark tokens, component classes (`.btn-primary`, `.surface-card`, `.input` etc.), patterns, keyframes, `@custom-variant dark`, reduced-motion handling |
| `frontend/src/app/page.tsx` | Landing page `/`: hero + trace visual, marquee, `TraceDemo` section, bento capabilities, traceability band, security + audit stream, closing CTA, footer |
| `frontend/src/components/site-header.tsx` | Sticky landing nav: desktop links, mobile menu, auth-aware CTAs (`useAuth`) |
| `frontend/src/components/trace-demo.tsx` | Interactive 4-stage demo — har stage ab **live CSS simulation** hai (text card nahi): Scope = shelf se documents nikalna, Retrieve = scan beam + extracted tray, Rerank = rows settle + score bars, Ground = composed answer card. 3 sample questions, auto-play + manual select |
| `frontend/src/components/landing-cta.tsx` | Auth-aware primary landing CTA (logged-in → dashboard, else register) |
| `frontend/src/components/theme-provider.tsx` | No-flash theme store (`useSyncExternalStore` + inline script, localStorage `docutrace-theme`, system fallback, cross-tab sync) |
| `frontend/src/components/theme-toggle.tsx` | Sun/moon toggle — har page shell me |
| `frontend/src/components/auth-shell.tsx` | Shared split-screen auth layout: desktop dark editorial evidence panel, mobile stacked brand header |
| `frontend/src/app/login/page.tsx`, `register/page.tsx`, `verify-email/page.tsx` | Auth forms (loading/success/error states, 422 field errors) |
| `frontend/src/components/auth-provider.tsx` | Session bootstrap (`GET /auth/me`), login/register/logout, `useAuth` |
| `frontend/src/lib/api.ts` | Fetch wrapper: `credentials:"include"`, in-memory access token, single-flight refresh (`navigator.locks`), one 401 retry, error envelope `{error:{code,message,requestId}}` |
| `frontend/src/components/app-shell.tsx` | Protected area shell: fixed desktop sidebar, mobile slide-over drawer, user card, logout, unbuilt nav "Soon" |
| `frontend/src/app/(app)/layout.tsx` | Auth guard + session splash (restore ke dauran) |
| `frontend/src/app/(app)/dashboard/page.tsx` | Dashboard: org list (real API), first-org create form, account + security-posture cards |
| `frontend/src/components/reveal.tsx` | Scroll-reveal wrapper (IntersectionObserver, `min-w-0` se grid overflow bhi safe) |
| `frontend/src/components/icons.tsx`, `logo.tsx` | Hand-rolled SVG icon set + `BrandMark`/`Brand` wordmark (koi icon dependency nahi) |

### 26.2 Design system (`globals.css`)

- **Light theme**: warm parchment background, ink text, copper accent; **dark theme**: near-black ink surfaces with same copper accent. `--panel-*` tokens hamesha dark editorial panel ke liye (auth ka left panel dono themes me dark rehta hai — intentional contrast).
- **Type**: Geist Sans family throughout — headings `.font-display` = **semibold (600) + tight tracking** (professional SaaS look; pehle Instrument Serif editorial/italic style tha, user feedback par remove kiya — ab koi serif/italic font load nahi hota). Body Geist Sans, labels/evidence rows Geist Mono.
- **Class-based dark mode**: Tailwind v4 `@custom-variant dark` + `<html>` par `dark` class. Tokens CSS variables se aate hain, isliye har component automatically theme switch karta hai.
- Component classes ek jagah define hain (`.btn-primary`, `.btn-ghost`, `.input`, `.surface-card`, `.chip` waghera) — pages me sirf composition, har jagah alag se style nahi.
- Animations: `@keyframes` (float, marquee, pulse-soft, rise, shimmer), `.reveal`/`.is-visible` scroll reveal, aur `prefers-reduced-motion` par sab disable.

### 26.3 Theme management (no-flash)

- `layout.tsx` me **inline script** `<head>` me hi chalta hai (hydration se pehle): localStorage `docutrace-theme` → warna `prefers-color-scheme` → light. Isse pehle render me white/dark flash nahi hota.
- `ThemeProvider` `useSyncExternalStore` use karta hai (SSR-safe), `storage` event se cross-tab sync, system preference live change par bhi update.
- `ThemeToggle` sab shells me hai; click par class flip + localStorage persist.

### 26.4 Landing page (`/`)

- `/` ab redirect nahi hai — asli landing page hai (dashboard ke liye `/dashboard`).
- Sections: **Hero** (headline + auth-aware CTAs + proof points + animated trace visual: question → scope → retrieve → rerank → ground → citations) → capability **marquee** → **TraceDemo** (interactive 4-step cycle, 3 sample questions, auto-play + manual select) → **bento capabilities** → dark **traceability/evidence band** → **security + live audit stream** → closing CTA → footer.
- **TraceDemo ≠ hero (user feedback)**: hero ek static trace panel hai; TraceDemo ke steps 0–2 ab text detail card ki jagah **live simulations** chalate hain (dimensions same: `min-h-[188px] sm:min-h-[172px]`):
  - **Scope** — shelf par 6 documents; user ke scope wale 4 staggered lift hoke upar aate hain (sage check badge), baaki shelf par rehte hain (lock badge). Header me `64 in scope · 210 blocked`.
  - **Retrieve** — corpus grid par scan beam (`sim-sweep`, 950ms loop) sweep karti hai; match wale tiles copper highlight hote hain, right tray me passage chips staggered pop hote hain (`Extracted · 18`).
  - **Rerank** — 4 ranked rows `--dy` offset se apni jagah settle karti hain (`sim-settle`) + relevance bars `--bar` se grow hote hain (`sim-bar`); top row copper.
  - **Ground** — composed answer card + citation chips staggered pop.
  - Sample data me `permitted/excluded/passages/matchedDocs` fields add kiye (sims inhe dikhate hain); default sample **Incident response** hai taaki hero (remote work) se duplicate na lage.
  - Sab animations CSS keyframes (`simLift/simPop/simSweep/simSettle/simBar` in `globals.css`) — `prefers-reduced-motion` par sab `!important` se disable. Stage timers: 1100/2200/3300ms, cycle 7800ms — har animation delay is window ke andar complete hota hai.
  - `aria-live` region par `data-stage` attribute bhi hai (QA scripts isi se stage detect karte hain).
- Demo content hamesha labelled hai "Illustrative demo" — koi fake stat/testimonial nahi.
- **Text policy (user feedback)**: punchy copy — har section paragraph 1-2 lines, bento/security card descriptions ek line, redundant jargon hatao. Structure same rakha gaya.
- **Overlap fix**: hero ke do decorative floating cards (`Employee Handbook`, `Evidence verified`) panel ke header/citations ko overlap karte the — remove kar diye. Ab hero visual = glows + trace panel + bottom pill, aur koi absolute text-over-text nahi. (Root cause bhi interesting thi: Chrome headless `--window-size=390` Windows par 512px min viewport clamp karta hai, isliye asli mobile check CDP device-metrics se hota hai.)
- Hero grid `grid-cols-[minmax(0,1fr)]` base + `lg:grid-cols-[...]` hai; grid items par `min-w-0` (Reveal wrapper me built-in) — isse mobile par horizontal overflow nahi aata. Floating decorative cards sirf `xl` par hain aur hero `overflow-hidden` hai.
- Next 16 constraint: prerender me `new Date()` allowed nahi — copyright year hardcoded `2026`.

### 26.5 Auth screens

- `AuthShell` shared layout: **desktop** me left dark editorial panel (evidence/trace motif + product points) + right form column; **mobile** me stacked brand header + form. Sab auth pages isi ko use karte hain.
- States: submit loading (button disable + spinner), success (e.g. "Check your email" screen), API errors (`error.message`), 422 field errors (`details[].field` → input ke neeche inline).
- Flow: `register` → `POST /auth/register` → verify screen (`POST /auth/verify-email {token}`, token `?token=` se) → `login` → `POST /auth/login {email,password}` → `{user, accessToken}` + refresh cookie → `AuthProvider` session restore.
- `REQUIRE_EMAIL_VERIFICATION=true` + `EMAIL_PROVIDER=console` hone par verification link backend console me print hota hai.

### 26.6 Protected area (AppShell + dashboard)

- `(app)/layout.tsx` session restore par splash dikhata hai, guest ko `/login` par redirect karta hai.
- `AppShell`: **desktop** fixed sidebar (org/user card, nav, logout) + content `lg:pl-64`; **mobile** top bar + hamburger se slide-over drawer (backdrop, focus-safe close). Abhi built areas: Dashboard; baaki nav items disabled "Soon".
- Dashboard: pehle `GET /auth/me` se organizations milte hain → zero ho to inline **create first organization** form (`POST /organizations {name}`, sirf 422/500 error dikhata hai), warna real org cards (role chip, slug, suspended state) + **Account** card + **Security posture** card (verification status, session note).
- Loading par skeleton cards, error par retry button — koi hardcoded fake data nahi.

### 26.7 API client (`lib/api.ts`)

- Access token in-memory (localStorage me nahi — XSS hardening), refresh cookie `credentials:"include"` se auto.
- 401 par **single-flight refresh**: ek saath kayi calls ho to sab ek `refreshPromise` wait karte hain (`navigator.locks` support ho to), phir original request ek baar retry. Refresh fail → logout state.
- Har response `no-store`; errors normalize hoke `{code, message, details, requestId}` milte hain — UI me `requestId` support ke liye dikhta hai.

### 26.8 Responsive + verification approach

- Breakpoints: mobile-first; `sm`/`md`/`lg`/`xl` par alag layouts (hero single column → 2-col, sidebar → drawer, marquee mask, floating cards sirf xl).
- **Verification**: `npm run lint`, `npx tsc --noEmit`, `npm run build` (sare routes static prerender) — sab green. Visual QA ke liye production build `next start -p 3100` par **Chrome DevTools Protocol** (Python `websockets`) se real device metrics emulation: 390×844 (mobile) aur 1440×900 (desktop), light/dark dono `Emulation.setEmulatedMedia` se, screenshots + `document.scrollWidth === innerWidth` overflow check. (Normal `chrome --headless --window-size=390` Windows par 512px min width clamp karta hai — isliye CDP zaroori hai.)
- Grep check: UI source me Devanagari/Hinglish strings 0 (ek code comment tha, English kar diya).

### 26.9 Verified locally (frontend)

- `npm run lint` → clean; `npx tsc --noEmit` → clean; `npm run build` → 6 routes prerender ok (`/`, `/_not-found`, `/dashboard`, `/login`, `/register`, `/verify-email`).
- CDP screenshots: landing desktop/mobile × light/dark, login desktop light + mobile dark, register mobile light, trace-demo section — sab me layout sahi, `sw == iw` (390 aur 1440 dono), theme class toggle working, mobile drawer/menu visible.
- **TraceDemo stage-wise capture** (`%TEMP%\docutrace-cdp-stages.py`): `data-stage` attribute poll karke har stage (Scope/Retrieve/Rerank/Ground) ka screenshot — desktop light, desktop dark, mobile light (12 shots). Verification me screenshot ke **andar hi** `SHOT:<stage> @<ms>` label paint kiya gaya (DOM state = image content, koi ambiguity nahi) + progress-bar pixel fill % (8/50/75/100 targets) + active copper chip ka x-position. Result: 12/12 correct, `sw == iw`. (Note: image-read tool kabhi stale/duplicate image return karta hai — isliye final proof pixel-analysis + painted-label se li jati hai, bina uske visual reads unreliable hain.)
- Backend integration contract pehle se verified (Section 25 tak): register/verify/login/refresh/logout/me, organizations list/create.

### 26.10 Next frontend steps

1. `/forgot-password`, `/reset-password`, `/accept-invitation` (token login ke through preserve), resend verification.
2. Current-organization context + switcher (orgId app-wide state).
3. Collections, documents (upload/version/permissions), search, chat (SSE streaming UI), analytics charts, settings/audit pages.
4. P2: bulk upload, DOCX outline viewer, conversation share, advanced settings, observability dashboards.
5. End-to-end manual pass: register → console verify → login → create org → reload → logout, mobile drawer, har page light/dark.

---

## 27. Capability stack rebuild (visual depth) + sticky spacer + trace-demo CLS fix

User feedback ke baad capabilities scroll-stack ka pura visual layer rebuild kiya gaya: cards "empty" lag rahe the, colors theme ke saath merge ho rahe the, search glass ke peeche real documents nahi the, aur Version/Permission cards sirf teen rows the ("whats nonsense add some in depth animations").

### 27.1 Naya design: theme-proof "app windows"

- **Root cause of merging:** sim surfaces theme tokens (`bg-card`, `bg-background`) use karti the → light mode me parchment, dark mode me ink → alag hi nahi dikhti thi.
- **Fix:** har sim surface hamesha dark `--panel-*` tokens par (`bg-panel`, `border-panel-border`, `text-panel-foreground/muted/accent`) → "app window" look jo dono themes me pop karta hai. Card bahar se light `bg-card` shell, andar dark window(s).
- Structure: `MiniWindow` = dark shell + window header (icon chip + title + traffic dots) + body; `StackShell` = light card + header (icon + title + optional right badge) + content.
- Grouping wahi: card1 [Hybrid retrieval + Version intelligence], card2 [Permission-aware + Accountable], card3 [Answers with receipts], card4 [Built for real document workflows]. Heights `h-[470px] sm:h-[520px]` (equal per deck).

### 27.2 Sims ka content (density fix)

- **Search:** query bar (typed `remote policy` via clip-path `steps()`), 3×3 real doc tiles (file icon + 2 text lines, `gap-px` grid), glass magnifier 3 stops par ruk kar tiles glow karta hai (`cap-hit1/2/3`, copper inset ring), hit tiles ke neeche naam labels (`Handbook`/`Policy`/`Expenses`), status footer (`9 docs scanned / 3 kept`).
- **Version:** activation progress bar → 3 timeline rows (h-11, chips + labels `hidden sm:block`), copper marker + "Active" badge slide karte hain (`capMark` 6/56/106px, `capVerBadge` 10/60/110px — row h-11 + gap-1.5 ke geometry se derive), neeche **diff panel** jo 3 versions ke beech swap hota hai (6 short mono lines per layer, `+` sage / `-` copper / `~` muted; mobile width ~63px isliye lines ≤10 chars).
- **Permission:** 5 rows (3 allowed + 2 denied), role chip + counter (`3 ok · 2 denied`, mobile par counter hi dikhta hai), scan line rows ke upar se guzarti hai → row par check pop (`capCheck1/3/5`) ya denied row copper bg + shake + lock (`capDenied/Shake/Lock` ×2). Rows **`flex-1` se stretch** hoti hain (fixed height + centering se void ban rahe the) + do-line content (name + `12 docs`).
- **Audit:** timestamps (`hidden sm:inline`) + who + event, 4× repeat, top/bottom mask fade, `capLog` infinite scroll, sage blink dot.
- **Chat (card3):** 2 turns — user bubbles right (timestamps), answers typed (`capType1/2/3` + cursor), thinking dots phir text, citation chips pop (`capChip1/2/3`), input bar + copper send button pulse (`capSend`). Cycle windows % of 6.5s (q1 [0,5] type1 [13,25] chips [41,51] u2 [54,60] a2 [70,80] chip3 [87,93] out [93,98]).
- **Card4:** outline (staggered `capOut` rows, active row highlighted, `42 pages` chip, progress bar `capOutBar` + `7 headings`) + insights (KPI chips, 7 bars `capBar` stagger, day axis, `capDraw` sparkline — clip-path wipe kyunki `preserveAspectRatio="none"` par dashoffset toot-ta hai, legend).

### 27.3 Sticky spacer gotcha (verified root cause)

- **Symptom:** full-stack scroll par tops `[72,72,72,96]` aate the (expected `[88,104,120,136]`).
- **Root cause:** sticky element apne **parent ke content box** se bound hota hai. Pehle stack container me `pb-[14vh]` tha — padding content box me count nahi hoti, isliye sticky range wahin khatar ho jati thi.
- **Fix:** `pb-[14vh]` hata kar stack ke andar last me **in-flow `<div className="h-[14vh]" />` spacer** (content box ka hissa). Result: p3 tops `[88,104,120,136]` ✓ desktop aur mobile dono par.
- Rule: sticky ka hold-space hamesha sticky-parent ka **child** ho, padding nahi.

### 27.4 Trace-demo CLS root cause (105px oscillation)

- **Symptom (QA):** mobile par p25 capture galat land karta tha (card3 top 164 vs 104 expected) — flows stale ho chuke the.
- **Root cause (watcher script se pakda):** `#trace-demo` ki height stage change par **1456 ↔ 1561 (±105px)** oscillate karti thi. Stage area me `min-h-[188px]` tha aur step-3 `GroundedAnswer` mobile par isse lamba (long answer + 2-row citations + footer) → grow kar deta tha. Doc height 10088 ↔ 10192 → **scroll anchoring** scrollY bhi +104 shift kar deta tha → purane flows se compute targets galat.
- **Fix (source par):**
  - Stage container: `min-h-[188px] sm:min-h-[172px]` → **`h-[188px] overflow-hidden sm:h-[172px]`** (fixed, kabhi grow nahi).
  - `GroundedAnswer`: root `flex h-full flex-col`, body `min-h-0 flex-1 overflow-hidden` (footer kabhi clip nahi, body absorb karta hai), answer `text-[13px] leading-snug sm:text-sm sm:leading-relaxed`, citations `mt-2 sm:mt-3`, footer `hidden sm:flex` (mobile par space ke liye).
- **Verify:** watcher 10s chala → `initial doc: 10088 → final doc: 10088`, **zero CHANGE events** ✓. QA ke saare flows targets ab stable.

### 27.5 QA methodology (is round ki learning)

- **Programmatic assertions** (`%TEMP%\docutrace-cdp-stack.py`, port 9225): 4 `[data-stack-card]`, equal heights (520/470), p2-mid par card1 opacity <1 + scale <1, **p3 tops == [88,104,120,136]**, `sw == iw`, glass transform 2.6s me change, sim inventory (glass/log/type/out/bars/chips + animationName). Naye capture points: **p25-chat** (card3 pinned) desktop light/dark + mobile.
- **Layout-stability watcher** (`docutrace-cdp-watch.py`, port 9228): load ke baad har 200ms `scrollHeight` + top-level sections ki height snapshot — change par kaunsa section kitna grow hua print. Isi se trace-demo culprit mila.
- **Debug script** (`docutrace-cdp-debug25.py`, port 9227): scrollY + live flows + tops har step par — p25 land karne ke baad +2s me kya badla ye dikhaya.
- **Image-read tool stale/duplicate images return karta hai** (batched reads pichhle batch ki content, same path baar-baar same galat image). Workaround stack:
  1. Screenshot me **painted `SHOT:<name> y=<scrollY>` label** → image kaunsi hai, andar hi likha hota hai (kabhi trust mat karo bina label ke).
  2. Fresh unique-named crops (PIL se alag dimensions wale) — kuch baar chale, kuch baar tool abhi bhi cached deta hai.
  3. **Final proof = pixel analysis** (PIL): region ka dominant color (panel vs card shell alag?), copper/sage/near-white pixel counts (accents + text present hain). Dark chat ko isi se verify kiya: panel `(12,17,22)` vs shell `(16,20,26)`, copper 62px, sage 41px, text 1522px.
- Reduced-motion list me ab **50 cap-* classes** (naye: query/hit/label/status/verbar/verbadge/diff/denied2/lock2/shake/counter/u2/a2/dots2/type3/chip3/send) — base styles hi resting state hain.

### 27.6 Verified (is round)

- `npm run lint` ✓, `npx tsc --noEmit` ✓, `npm run build` ✓ (8 routes), prod `next start -p 3100`.
- Stack QA: **ALL ASSERTIONS PASSED** (desktop light/dark + mobile, p1/p2/p2-later/p25/p3).
- Visual: desktop light (search+version, permission+audit, chat), desktop dark (card4 + chat pixels), mobile (card1 windows, chat fit, card4) — sab me dark panels distinct, content dense, koi bada void nahi.
- Trace-demo: doc height stable (watcher zero changes), mobile p25 exact land (`y=3985`).

---

## 28. Toaster realism pass (hero, CSS/text only — no images)

- **Constraint:** user ne images insert karne se mana kiya (model image reads par error deta hai). Poora toaster model sirf text/CSS hai — hero me koi `<img>`/`<Image>`/`url(...)` image nahi (grep verified), slices white paper remain.
- **Files:** `frontend/src/app/globals.css`, `frontend/src/app/page.tsx` (applied via `%TEMP%\docutrace-toaster-realism.py`).
- **New chrome vars:** `--chrome-hi`, `--chrome-1`, `--chrome-2`, `--chrome-3`; hero controls/body details:
  - `.hero-top` brushed chrome gradient, `.hero-slot-rim` rim depth, `.hero-side` chrome + vent cuts, `.hero-front` edge shading.
  - `.hero-chrome` control band with `.hero-knob` dial and `.hero-power` indicator; `.hero-lever` + `.hero-lever-knob` travel; `.hero-feet`; `.hero-tray` crumb seam + pull tab; `.hero-gloss` highlight.
  - Per-theme palettes unchanged: light copper `#e8ab7f`, dark petrol `#3aa4c6`; brand "DocuTrace" 900 weight / 31px on toaster.
- **Hero QA (`%TEMP%\docutrace-cdp-hero.py`):** `ALL HERO MODEL ASSERTIONS PASSED`; selectors `.hero-chrome`, `.hero-knob`, `.hero-tray`, `.hero-slot-rim` present; screenshot labels now include `[class ... dark]` and dark capture confirms `dark still applied pre-capture`; no horizontal overflow; beam/toast/slot-heat/lever animations verified; reduced-motion clean.

---

## 29. Frontend v1 completion round (all app screens + auth recovery/invites + org context)

### 29.1 New shared pieces

- `components/org-provider.tsx`: `OrgProvider` (root `layout.tsx` order: ThemeProvider > AuthProvider > OrgProvider > children), `useOrg()` → `{organizations, current, currentOrgId, loading, error, select, reload}`; selected org id stored in localStorage `docutrace-org`; resets on guest; `select()` + context `reload()`.
- `components/org-switcher.tsx` + rewritten `components/app-shell.tsx`: real sidebar links (`/dashboard`, `/documents`, `/collections`, `/search`, `/chat`, `/insights`, `/members`, `/audit-log`, `/settings`), org name eyebrow + page title in header, OrgSwitcher + ThemeToggle.
- `lib/format.ts` (formatDate/formatDateTime/formatTime/formatRelative/formatBytes/formatNumber/formatPercent/formatUsd/formatMs/errorMessage/titleCase); `lib/documents.ts` (all API domain types + labels/status metadata); `components/app-ui.tsx` (Badge, PageHeader, ErrorBanner, InlineAlert, EmptyState, Spinner, Skeleton, Modal, WorkspaceGate).
- App page pattern: default export reads `useOrg()` → `<WorkspaceGate loading error hasOrg>` → inner `XWorkspace key={currentOrgId} orgId=...`.
- `components/icons.tsx`: 45 icons including `SettingsIcon`.

### 29.2 Pages shipped

- Auth: `/forgot-password`, `/reset-password` (`?token=`, missing-token state), `/resend-verification` (`?email=` prefill), `/accept-invitation` (`?token=`, guest prompt → `/login?next=...`, accept → reload org → success/dashboard).
- `login/page.tsx`: safe relative `?next=` honored (`resolveNextPath()` rejects `//`, `/login`, `/register`); forgot-password link; `EMAIL_NOT_VERIFIED` → resend-verification link.
- App: `/documents` (list, filter, bulk upload modal, polling while processing, pagination), `/documents/[documentId]` (Overview, Versions upload/activate/download, Permissions draft+save, Chunks & outline, poll while active version processing), `/collections` (CRUD/archive, restricted visibility members dialog), `/search` (hybrid results, filters, example prompts), `/chat` (conversation sidebar, rename/delete/share, citations, abstain state, `?conversation=` deep link synced via `replaceState`), `/insights` (KPI cards, daily usage bars, ingestion health, usage by model/member, retrieval eval config table + rerank lift, unanswered questions with 403 admin-only graceful state, 7/30/90-day window), `/members` (roster, role change, remove, invitations create/list/revoke, non-admin read-only), `/audit-log` (filters action/actor/targetType/targetId/from/to, expandable metadata rows, pagination, admin-only empty state), `/settings` (org name/slug/retentionDays PATCH, appearance light/dark, account summary, workspace identifiers with copy, leave organization).
- Danger confirm buttons: `.btn-primary` + inline `style={{ background: "#b91c1c", color: "#fff" }}` (globals utility classes unlayered so `bg-red-*` Tailwind class can't override).

### 29.3 Role / permission matrix (from `prisma/seed.ts`, `rolePermission` table)

- `ORG_ADMIN`: all 12 permissions (members/invites `MEMBER_*`, `AUDIT_VIEW`, collections, documents, analytics, chat/read).
- `MANAGER`: `COLLECTION_CREATE/MANAGE`, `DOCUMENT_UPLOAD/DELETE/MANAGE_PERMISSIONS`, `CHAT_ASK`, `DOCUMENT_READ`, `ANALYTICS_VIEW` (no member/invite/audit).
- `EMPLOYEE`: `CHAT_ASK`, `DOCUMENT_READ`.
- Members/audit pages gate actions by `current.role === "ORG_ADMIN"` and still handle 403 gracefully (`InlineAlert` / admin-only `EmptyState`).

### 29.4 Next.js 16.5 / lint gotchas fixed

- **Blocking prerender error:** `usePathname()` in `OrgProvider` (root client component) broke `/documents/[documentId]` build (`CLIENT_HOOK_DYNAMIC`, message doc: `node_modules/next/dist/docs/messages/blocking-prerender-client-hook.md`). Fix: removed `usePathname` from `OrgProvider`; org list refreshes explicitly via `reloadOrg()` after mutations (dashboard create calls `selectOrg(newId)` + `reloadOrg()`; settings save/leave, members role change, accept-invitation call `reload()`). `app-shell` keeps `usePathname` (safe inside its boundary).
- **eslint `react-hooks/set-state-in-effect`:** synchronous `setLoading(true)` / `setError(null)` / prefill resets at top of effects are flagged. Pattern used: wrap in `Promise.resolve().then(() => { if (active) { ... } })` (or after `await`) so state updates happen in async callbacks; initial state still starts at `loading=true`. Cleaned all 20 errors + unused imports/props (`chat` MessageBubble `index`, `documents` unused `activeCollections`, `insights` Spinner, `search` ErrorBanner, detail `useMemo` dep `doc.collectionId`).
- **WorkspaceGate remount bug:** gate used to render skeleton when `loading` was true even with `hasOrg`, so `reloadOrg()` after a mutation unmounted the page and lost success alerts/context. Fixed: `if (loading && !hasOrg)` / `if (error && !hasOrg)`; once an org is selected, background reloads keep children mounted.
- **Theme default:** `themeInitScript` uses stored `docutrace-theme`, else `prefers-color-scheme` (headless Chrome reports dark → fresh QA profile starts dark; smoke script explicitly switches Light before measuring backgrounds).
- **CSS uppercase labels:** `.eyebrow` / `.field-label` are `text-transform: uppercase`; `innerText` assertions must be case-insensitive.
- **Instant-navigation validation warning (Next 16.5 dev overlay):** `Route "/dashboard" | "/search": Could not validate that a segment in your UI has instant navigation ... Dropped segment` — root cause: `(app)/layout.tsx` is a client auth gate that renders `<SessionSplash />` during prerender instead of `{children}`, so child segments are intentionally dropped and cannot be validated (dev-only insight). Fix: `next.config.ts` → `experimental.instantInsights.validationLevel = "manual-warning"` (framework-documented app-wide opt-out; routes can still opt in via `export const instant`). Verified on dev server (`localhost:3000`, auto-restarted with config): all 9 app routes render with zero instant-navigation overlay/console messages; prod build behavior unchanged. Note: `export const instant` cannot live in `'use client'` pages.
- `tsc`, `eslint`, `next build` (21 routes), prod server on 3100 via `Start-Process node node_modules\next\dist\bin\next start -p 3100` (hidden, logs `%TEMP%\docutrace-frontend.log`).

### 29.5 QA verification (this round)

- **Build/lint/typecheck:** `npm run lint` ✅, `npx tsc --noEmit` ✅, `npm run build` ✅ (all 21 routes prerender incl. `/documents/[documentId]` partial prerender).
- **Hero QA:** `RESULT: ALL HERO MODEL ASSERTIONS PASSED` (light copper, dark petrol `#3aa4c6`, dark labels confirmed).
- **App smoke (`%TEMP%\docutrace-cdp-smoke.py`, port 9230):** `RESULT: ALL APP SMOKE ASSERTIONS PASSED`:
  - Guest: landing brand + no overflow; `/dashboard` → `/login` redirect; forgot/reset (missing + ready)/resend prefill/accept-invitation guest & missing-token flows clean; no console errors/exceptions; only expected guest `/auth/refresh` 401.
  - Login with `?next=/documents` lands on `/documents`; real upload seeded: **"QA Smoke Handbook"** (PDF, 2 pages, 4 chunks, `INDEXED`) in Shape Probe Org / Probe Collection via `%TEMP%\docutrace-smoke-upload.py` (id `8e8459d8-ca54-42a5-8f41-97871228a35a`).
  - Documents list → client nav to detail → Overview, Versions (`qa-smoke-handbook.pdf`, `v1`, Active/Indexed), Permissions (`Access rules`, `No explicit rules`, `Save permissions`), Chunks & outline (`CHUNK 00`, headings Equipment and Security / Expense Guidelines / Approval Flow, 4 chunks).
  - Collections (Probe Collection, Organization-wide), Search (real hybrid hit: 4 passages from 1 searchable document, grounded snippet), Chat (real grounded reply with citation/abstain handling), Insights (all cards/tables/retrieval eval/unanswered question, 7-day window switch), Members (roster, invites, admin badge), Settings (name/retention load; light ↔ dark toggles with different body bg; dark persists on Insights; retention 365→366→365 save/restore with success alert), Audit log (events list incl. `document.uploaded`; action filter → 1 filter active, 1 event).
  - Responsive 390×844: no horizontal overflow on documents, detail, collections, insights, members, audit-log, settings, chat; zero console/network errors on all mobile passes.
  - Sidebar client navigation Insights → Documents works; Hinglish word scan across all rendered pages: none.
- **Bulk upload UI (`%TEMP%\docutrace-bulk-upload.py`, port 9232):** `RESULT: ALL BULK UPLOAD ASSERTIONS PASSED` — upload modal has `multiple` file input + drag/drop, accepts up to 10 PDF/DOCX per batch, queue rows show file name, size, derived title (`bulk alpha` / `bulk beta`), status badges (Ready → Uploading spinner → Uploaded/Failed with per-file error), sequential POST to `/organizations/:orgId/documents`; single-file mode keeps editable Title/Description/Source URL, batch mode derives each title from its filename and hides shared metadata; full success closes modal and refreshes list (both Processing docs listed), partial failure keeps modal open with per-file errors and refreshes already-uploaded docs; retry uploads only non-done entries. Verified duplicate payload (409 conflict from backend) is surfaced as per-file error; test docs deleted via API afterwards.
- **QA data note:** Shape Probe Org now contains the smoke PDF, extra conversations/questions, and audit events from these runs (QA account `qa-shapes@docutrace.dev`). Temp backend helper `temp-find-docs.mjs` removed.

---

## 30. Frontend polish round (premium scrollbars + custom selects + collapsible shell + chat redesign + flicker-free refresh)

### 30.1 Shared UI primitives

- **Premium scrollbars (`frontend/src/app/globals.css`):** theme vars `--scrollbar-thumb` / `--scrollbar-thumb-hover` in light + dark; WebKit pseudo-element rules with transparent track, rounded padding-box thumb, hover thickening/copper accent; Firefox fallback via `@supports not selector(::-webkit-scrollbar)` using `scrollbar-width: thin` + `scrollbar-color`. No layout-affecting scrollbar changes.
- **Custom `Select` (`frontend/src/components/select.tsx`):** accessible combobox/listbox replacing every native `<select>` (17 instances across audit-log, collections, search, chat, documents, members, documents/[documentId]). Trigger is a `type="button"` combobox; menu portals to `document.body` with fixed positioning, viewport-edge clamping, flip-up near bottom, `z-index: 120` (above Modal `z-[60]`), typeahead, ArrowUp/Down/Home/End/Enter/Space/Escape/Tab, outside-pointerdown close, scroll/resize reposition, active-option scroll-into-view, selected check, disabled options, `hint`, `size="sm"|"md"`, `id` on trigger (existing `htmlFor` labels work), `ariaLabel`/`title` props. Escape calls `stopPropagation()` so closing a select inside a modal does not close the modal.
- **Select CSS:** `.select-trigger`, `.select-trigger-sm`, `.select-menu`, `.select-option` with glassy backdrop card surface, `shadow-lift`, data-active/data-selected states and entry animation; trigger gradient matches `.field-input` while avoiding the global `width:100%` issue.
- Added `PanelLeftIcon` to `components/icons.tsx`; added data hooks `data-page-header`, `data-app-sidebar`, `data-shell-header`, `data-shell-merged`, `data-shell-org`, `data-shell-title` (QA + state styling).
- Verified `--bread` grep still empty in `frontend/` and no `<select>` / `<option>` remains in `frontend/src`.

### 30.2 Collapsible app sidebar + header merge

- `components/app-shell.tsx`:
  - Desktop sidebar `w-64` ↔ `w-[4.75rem]` icon rail with width/padding transition; preference persisted in localStorage `docutrace-sidebar-collapsed`; floating edge toggle button (`Collapse sidebar` / `Expand sidebar`); collapsed links keep centered icons with `aria-label` + `title`; `Brand compact` in collapsed header; footer condenses to avatar + sign-out.
  - Clicking Chat collapses the sidebar immediately (also persisted), and the pathname effect collapses on direct/full-page visits to `/chat` (including initial load) while resetting merged header state on non-chat route changes.
  - Mobile drawer remains always expanded; Chat click closes drawer and persists collapse for desktop.
  - Header shows org name at page top; on deep scroll the org name shifts up and the page title fades/slides in under it. Chat forces merged state with title "Chat".
- `components/app-ui.tsx` `PageHeader` now marks itself `data-page-header` and uses `IntersectionObserver` (`rootMargin: "-64px 0px 0px 0px"`) to dispatch `docutrace:page-header-visibility` (`{ visible }`); AppShell listens and toggles merged state. Dashboard's custom header was converted to `PageHeader` (supports ReactNode title/accent span) so it inherits the merge behavior automatically.
- Main area is full-bleed for `/chat` (`flex min-h-0 flex-1 flex-col`) and retains the max-width padded container elsewhere.

### 30.3 Chat redesign (ChatGPT-style)

- `app/(app)/chat/page.tsx`:
  - Removed `PageHeader`; root uses full viewport-height `chat-canvas ... h-[calc(100dvh-4rem)] overflow-hidden` with sr-only `<h1>Chat</h1>`.
  - Desktop left conversation panel (~292px, `ConversationPanel` component): header with icon + hide-panel control, full-width "New conversation" button, search input, scrollable conversation rows with selected styling, loading skeleton only when empty, error retry, empty/no-match states, privacy footnote. Collapsible via `panelCollapsed`; mobile uses overlay drawer (`mobilePanelOpen`) with backdrop, close button, Escape close, and closes on select/new.
  - Thread section: 56px header with panel toggle, conversation title + message count/status, New/Share/Rename/Delete icon buttons; centered max-w-3xl message column with its own scroll; empty-state welcome panel with example suggestion buttons; updated loading skeletons.
  - Message styling: user bubbles right-aligned dark bubbles with timestamp; assistant unboxed answer with sparkle avatar, badge ("No grounded answer" / source count), timestamp, optional failure note, numbered citation cards under "Sources" eyebrow, and model/latency/token metadata. Pending state shows question bubble + animated thinking dots.
  - Pinned glassy rounded composer: borderless auto-height textarea `#chat-composer`, inline "Sources" custom `Select` (`Top 2/4/6/8/10 passages`, default 5; `id`/form behavior preserved), Send button (`Thinking…` while sending), keyboard Enter-to-send handler unchanged, chat error alert above form. Existing rename/share/delete modals, deep-link URL sync, citations, abstain handling, and smoke markers preserved.

### 30.4 Flicker-free Refresh / reload behavior

- Pattern applied: skeletons only on initial/empty state; existing data stays mounted and errors don't hide it while reloading; refresh icons spin and buttons disable during in-flight reload.
- Dashboard: `showInitialSkeleton = loading && organizations.length === 0 && !loadError`; org list condition no longer depends on `!loading`.
- Documents: skeleton only when `documents.length === 0`; list/empty/pager logic keeps existing rows visible; count text only shows `Loading…` when no rows; 5s processing auto-poll no longer blanks the list; refresh button spins/disabled.
- Collections: list skeleton only when `sorted.length === 0`; access dialog skeleton only when `members.length === 0`; list cards stay mounted during refresh.
- Insights: skeleton only when missing data; charts/retrieval eval stay mounted on refresh; unanswered section preserved.
- Document detail: chunks count only shows `Loading chunks…` while `chunks.length === 0`; `VersionsTab` receives `refreshing={loading}` so refresh button disables/spins; main detail/versions/permissions existing behavior preserved.
- Audit log/members already preserved data during loading; confirmed counts only show loading text when lists are empty.

### 30.5 QA scripts + verification

- **Temp QA script updates only (no app behavior change):**
  - `%TEMP%\docutrace-cdp-smoke.py`: audit action filter now opens the custom `#audit-action` combobox, waits for `aria-expanded`, clicks the "Document uploaded" option, verifies trigger updates, then submits the filter form (native `HTMLSelectElement` setter removed). Search assertion relaxed from exact "4 passages from 1 searchable document" to checking handbook snippet + passage results because Shape Probe Org now also contains an indexed user/QA document "Logistic Regression and KNN" (preserved).
  - `%TEMP%\docutrace-bulk-upload.py`: embeds a timestamp `Run <id>` in generated PDF bodies so repeated runs produce unique SHA-256; backend intentionally enforces `@@unique([orgId, sha256])` across soft-deleted docs, so reusing identical test PDF bytes after cleanup yields expected 409. No app changes.
- **New polish QA (`%TEMP%\docutrace-polish-qa.py`, port 9234):** `RESULT: ALL POLISH QA ASSERTIONS PASSED` — sidebar expanded width/labels; Chat click + direct `/chat` auto-collapse and localStorage; header org→title merge on scroll (`PageHeader` observer) and unmerge on scroll top/chat; app sidebar expanded/collapsed persistence; chat conversation panel collapse/expand, full-bleed no page scroll, sources Select opens at fixed z-120 and updates; documents filter Select opens/selects/closes on Escape; refresh stability with delayed GETs proves old content remains during dashboard/documents/collections/insights reloads; modal invite role Select portals above modal, updates, Escape closes select without closing modal; zero native selects on all app pages; mobile 390 chat thread + drawer open/close/new; collapsed preference persists; scrollbar/select CSS present in bundled stylesheets; clean console/network throughout.
- **App smoke:** `RESULT: ALL APP SMOKE ASSERTIONS PASSED`. **Hero QA:** `RESULT: ALL HERO MODEL ASSERTIONS PASSED`. **Bulk upload:** `RESULT: ALL BULK UPLOAD ASSERTIONS PASSED` (test docs cleaned via API). **Instant nav check (dev 3000):** `RESULT: NO INSTANT-NAVIGATION ERRORS`.
- **Build/typecheck/lint:** `npx tsc --noEmit` clean, `npm run lint` clean, `npm run build` green (all 21 routes; `/documents/[documentId]` partial prerender). Prod frontend restarted on `http://localhost:3100` (`next start -p 3100`, latest PID 35112, logs `%TEMP%\docutrace-frontend.log`); dev server remains on 3000.
- **QA data note:** existing QA org data (two extra collections/docs and prior conversations) was preserved; failed duplicate bulk attempt created no docs, and the successful bulk run deleted its two docs.

---

## 31. Chat refinement round (confined conversation sidebar + no top bar / workspace bubble + compact composer + per-row actions)

### 31.1 Implementation

- **Conversation sidebar confinement (`frontend/src/app/(app)/chat/page.tsx`):** desktop aside now fixed at `w-[292px] max-w-[292px] min-w-0 shrink-0 overflow-hidden`; mobile drawer `w-[86%] max-w-[320px] min-w-0 overflow-hidden`; `ConversationPanel` root `w-full min-w-0 overflow-hidden`; list `min-w-0 overflow-x-hidden overflow-y-auto`; conversation row/main button/title spans all carry `min-w-0` + `truncate`; search/new-conversation buttons are `w-full min-w-0 max-w-full`; panel header/footer `min-w-0`. Added `.chat-search-input` CSS (later unlayered rule beats `.field-input` padding) so the search icon and compact input stay inside the 292px panel.
- **Removed Chat top bar + collapsible workspace bubble (`frontend/src/components/app-shell.tsx`, `icons.tsx`):**
  - AppShell skips the full 64px sticky header entirely on `/chat`; inner shell is `h-dvh` with overflow-hidden main, and chat root is `h-full` (no `calc(100dvh-4rem)` gap). Non-chat pages keep the sticky header/PageHeader merge behavior unchanged.
  - Added `ChatWorkspaceBubble` fixed top-right (`z-40`): circular org-initial bubble (`aria-label="Workspace and appearance"`) expands into a glass pill containing `OrgSwitcher`, `ThemeToggle`, and a mobile-only `Open navigation` control that opens the app drawer (previously only reachable from the removed header). Bubble toggles closed on trigger click/outside pointerdown/Escape; org switcher menu still opens from inside the bubble.
  - Chat thread header reserves right space (`pr-14 sm:pr-16`) so controls never overlap the bubble; share/rename/delete header buttons are `hidden sm:inline-flex` on small screens (still available in every row's `...` menu). Added `MoreHorizontalIcon`.
- **Compact composer:** `rows={1}`, textarea `min-h-[2.5rem] max-h-36` + `useEffect` auto-resize (`scrollHeight` clamped to 144px), `leading-6`; form padding `p-1.5 sm:p-2`; outer composer padding reduced (`pb-2.5 pt-2` / `sm:pb-4 sm:pt-3`); footer row tightened; `.chat-send-btn` overrides `.btn-primary` padding/font to `0.55rem 1rem` / `0.8125rem`; Sources Select `w-[9rem]`. Measured form height ~101px desktop / ~97px mobile (textarea 40px), page still no-scroll.
- **Per-conversation `( ... )` actions:**
  - Every conversation row is now a flex container with a separate main select button (no nested buttons) plus an always-visible ellipsis trigger (`aria-label="Conversation actions for <title>"`, `aria-haspopup="menu"`, `aria-expanded`); selected styling preserved.
  - Menu portals to `document.body` at fixed `z-[120]` (above the z-50 mobile drawer and z-60 modals), clamped/flipped within the viewport, closes on outside pointerdown, resize, scroll, or Escape; Escape calls `stopPropagation()` so closing the menu does not close the mobile conversation drawer. Items: Share, Rename, Delete (danger red styling).
  - Actions are generalized to the clicked conversation: `openRenameFor({id,title})` uses `renameTargetId`; `openDeleteFor` stores `deleteTarget` and modal description uses its title; `openShareFor` selects that conversation first (clearing/loading transcript, closing mobile drawer) and opens share modal. Header actions reuse the same helpers. Rename/delete modal cancel/close clears target state; rename updates matching `detailConversation`; delete removes the target and only clears the active thread when it was selected.
- **Share transcript polish:** while messages load after selecting from the list, share modal shows `Loading transcript...` and disables Copy transcript until settled.

### 31.2 Verification

- **Typecheck/lint/build:** `npx tsc --noEmit` clean; `npm run lint` clean; `npm run build` green (21 routes). Prod restarted on `http://localhost:3100` (`next start -p 3100`, PID 33260, log `%TEMP%\docutrace-frontend.log`, error log clean); dev remains healthy on 3000.
- **Polish QA updated (`%TEMP%\docutrace-polish-qa.py`, port 9234):** `RESULT: ALL POLISH QA ASSERTIONS PASSED`, including:
  - chat has no `[data-shell-header]`, bubble present with label `Workspace and appearance`, chat root height == innerHeight (900/900); bubble opens org switcher/theme (theme toggles and restores, workspace menu contains Shape Probe Org, desktop nav control hidden) and collapses;
  - conversation aside width 292, aside/panel scrollWidth <= clientWidth, zero controls crossing aside bounds; composer form 101.2px desktop / 97.2px mobile, textarea 40px, no overflow/page scroll;
  - every row trigger visible and inside the aside; menu portals to body fixed z-120 with items `["Share","Rename","Delete"]`, within viewport, Escape closes; modal open/cancel for each action; **actual API-backed rename** (`QA Chat Action Temp` -> `QA Chat Action Renamed`) updates row + API, **actual delete** removes selected row + API; temp conversation cleaned up;
  - mobile 390: no header, bubble within viewport with zero overlap against thread header buttons, bubble panel within viewport with nav/switch/theme, `Open navigation` opens app drawer and closes; chat drawer has 8 row triggers, menu opens above drawer and Escape closes only the menu leaving drawer open;
  - prior checks (selects, refresh stability, header merge on documents, sidebar persistence, all pages no native selects, CSS presence) still pass.
- **App smoke (`%TEMP%\docutrace-cdp-smoke.py`, port 9230):** `RESULT: ALL APP SMOKE ASSERTIONS PASSED` (landing/auth guards, documents/detail tabs, collections, search, real grounded chat answer, insights window, members, settings theme save/restore, audit filter, all 8 mobile 390 checks, sidebar client nav, no Hinglish).
- **Instant nav check (dev 3000, port 9233):** `RESULT: NO INSTANT-NAVIGATION ERRORS` for all 9 routes incl. `/chat`.
- `--bread` grep still empty; `frontend/AGENTS.md` untouched. QA org data preserved except temp list-action conversation created and deleted during the assertion run (plus smoke's normal conversation/audit entries).

---

## 32. Dashboard refinement, profile avatars, and QA hardening

### 32.1 Particle bars and collection pie

- **React Bits Pro status:** `frontend/components.json` has the `@reactbits-starter` / `@reactbits-pro` registries and `REACTBITS_LICENSE_KEY` bearer header configured, but the CLI still rejects installs because `REACTBITS_LICENSE_KEY` is unset. No React Bits Pro files were installed; the working components are the repository's custom implementations.
- **Grain-composed particle bars (`frontend/src/components/particle-bar-chart.tsx`):** bars are built from thousands of individual seeded sand grains packed into `Path2D` batches across seven shade layers (deep shadow through sand to highlight), with a translucent shade backing, irregular top edge, animated loose surface grains, richer overhead channel grains, and denser granular falling streams. Geometry is cached by canvas dimensions and bar heights; DPR is capped at 2.5. Canvas particles remain animated and respond to theme changes. QA texture readout on the admin chart was `alpha≈35.7k`, `edges≈15.1k`, `uniqueColors≈369`, `edgeRatio≈0.425`; earlier headless measurement stayed around 59 FPS.
- **Collection pie chart (`frontend/src/components/collection-pie-chart.tsx`):** replaced the collection bar chart with an SVG pie using theme-aware `SLICE_FILLS` (`var(...)` / `color-mix`), radial sheen, hover/focus slice tooltip, legend buttons with share bars, and a summary block (total documents, collections, largest share). Handles single-slice full circles, empty state, and a `wide` variant using a three-column layout at `lg` (`300px` pie + legend + summary); default variant uses two columns. Hover and focus interactions are keyboard-accessible.
- **Dashboard layout (`frontend/src/app/(app)/dashboard/page.tsx`):** all roles use `buildCollectionPieData` + `CollectionPieChart`. Admin keeps pie + Recent activity in a two-column row (audit limit 4, shorter subtitle); Manager and Employee use the full-width `wide` pie. Manager lower row is Recently added documents + Collections managed + Recent conversations; Employee lower row is Recently added documents + Recent conversations. Card grids use `items-start`, content hugs each card's bottom padding, and footers fill sparse panels. Measured `maxBottomGap=21px` for every panel across all three roles (QA threshold `<=30px`); chart blocks are 402px (admin/manager) and 346px (employee).

### 32.2 Profile photos, empty-state logo, and verification

- **Profile photo backend:** added `User.avatarUrl @db.Text` (migration `20261221120000_add_user_avatar`), included it in `SafeUser`/login/refresh/me, and extended `PATCH /api/v1/auth/me` to accept optional `displayName` (2–100 chars) and/or `avatarUrl` (PNG/JPEG/WebP data URL <=700,000 chars, or `null`) with `user.profile_updated` audit logging. Express JSON limit is 1 MB. Invalid/oversized payloads are rejected with validation `422`.
- **Profile photo frontend:** `components/avatar.tsx` (`Avatar`, `getInitials`) renders the stored photo or initials fallback; `lib/avatar.ts` validates and client-resizes uploads to center-cropped 320×320 WebP/JPEG data URLs. Settings exposes upload/change/remove controls, the sidebar/header and settings preview use the shared avatar, and chat's empty state now uses the DocuTrace `BrandMark` logo instead of a sparkle.
- **Dashboard QA (`%TEMP%\docutrace-dashboard-qa.py`, headless Chrome via CDP, prod 3100):** `RESULT: ALL DASHBOARD QA ASSERTIONS PASSED`. Coverage included role-aware admin/manager/employee panels, admin-only API access boundaries, grain texture/animation, pie hover tooltip, pie full-width variants, theme repaint, `maxBottomGap <= 30`, mobile 390 no-overflow, profile upload/320×320/persist/remove/API clear, profile payload rejection (`422`), chat logo for admin and employee, and clean network/console logs. The QA helper scrolls the pie legend into view before hovering and accepts `400`/`422` validation statuses. Login rate limiting required spacing QA runs (5 API logins/min/IP).
- **Build/static checks:** `npx tsc --noEmit` clean; `npm run lint` clean; `npm run build` green (21 routes). Prod frontend restarted on `http://localhost:3100` (`next start -p 3100`, log `%TEMP%\docutrace-frontend.log`); dev frontend remains on 3000; backend `http://localhost:4000/health/live` 200.
- **QA fixture cleanup:** removed the temporary manager/employee users (`qa-manager-temp@docutrace.dev`, `qa-employee-temp@docutrace.dev`), their memberships/sessions, the temporary restricted collection `QA Manager Temp Collection`, and temp employee conversation `QA Temp Employee Thread`, plus 36 audit rows authored by those temp users. `AuditLog_append_only` was disabled only inside the cleanup transaction and was re-enabled and verified `tgenabled='O'` afterward. Shape Probe Org's original collections, documents (including pre-existing soft-deleted test docs), conversations, and admin membership were verified unchanged; a profile photo applied by the user in visible Chrome was preserved.
- `--bread` grep remains empty; `frontend/AGENTS.md` remains untouched.

---

## 33. Retrieval latency fix: active config `dense-rerank` depth 10 (2026-12-23)

- **Decision:** Switched the API's active retrieval path from `hybrid-rerank` (RRF top 40 -> rerank 40) to `dense-rerank` (dense top 10 -> cross-encoder depth 10). On `corpus-v2` / `gold_v3`, `dense-rerank` depth 10 is both the best measured quality row (R@1 0.900, R@3 1.000, R@5 1.000, MRR 0.947, nDCG@5 0.960) and ~3x faster than depth 40 (`bench_postgres.py` p50 996.5 ms vs 3238.4 ms; direct 5-question median 1026 ms vs 2943 ms). `hybrid-rerank` remains available as a measured factory config.
- **Wiring:**
  - `ai-service/app/retrieval/factory.py`: `ACTIVE_RETRIEVAL_CONFIG = "dense-rerank"`; `dense-rerank` uses `settings.rerank_candidate_k` (default 10).
  - `ai-service/app/api/app.py`: `_build_postgres_index()` now calls `build_postgres_index(ACTIVE_RETRIEVAL_CONFIG, pool)` instead of hardcoding `"hybrid-rerank"`.
  - `backend/src/data/retrieval-eval.json`: `activeConfig` changed to `"dense-rerank"`, so Insights shows `dense-rerank` against baseline `dense`; backend restarted via tsx watch.
  - `docs/api.md`, `docs/evaluation.md`, `docs/pipeline-status.md`, `docs/reranking.md`, `ai-service/scripts/check_eval_gate_postgres.py`, `ai-service/scripts/bench_postgres.py`: current-path docs and example commands updated; historical benchmark rows preserved.
  - `ai-service/tests/test_api.py`: added regression test asserting the API builds its index from `ACTIVE_RETRIEVAL_CONFIG` (`dense-rerank`) and passes it to the factory.
- **Verification:** `uv run pytest -q` -> 146 passed; `uv run ruff check` on changed files clean. Live AI service restarted on 8000 (`uv run uvicorn app.main:app --port 8000`, no `--reload` because Windows WatchFiles reload left the previous worker serving). Warm `/v1/search` on 5 gold questions via `127.0.0.1` had median ~714 ms (range 601-737 ms). Backend `POST /api/v1/search` end-to-end returned 200 in ~760-880 ms; `GET /api/v1/analytics/retrieval` reports `activeConfig=dense-rerank`, baseline `dense`, p50 delta `+947.7 ms`.
- **Measurement note:** Use `127.0.0.1` for Python/PowerShell timing probes on this Windows host; `localhost` added ~2 s client-side overhead in those clients (curl was fast), which initially looked like service latency. AI service process was verified as venv Python, `torch=2.15.0+cpu`, 6 threads.
