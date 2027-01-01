# Architecture

This document explains how the Task Management API and its React web app are put together, so a reviewer can find their way
around the code quickly. Design decisions and their reasoning are recorded separately as
[Architecture Decision Records](adr/README.md).

## System overview

```mermaid
flowchart LR
    user([User / Admin]) --> web[React SPA<br/>Vite dev server :5173]
    web -- "HTTPS + JSON<br/>Authorization: Bearer JWT" --> api[ASP.NET Core Web API<br/>.NET 10]
    api -. "SignalR /hubs/tasks<br/>taskChanged { taskId, kind }" .-> web
    api -- "EF Core 10" --> db[(SQL Server)]
    api -- "Serilog" --> logs[[Console + rolling log files]]
```

| Component | Responsibility |
|---|---|
| React SPA | Screens from the brief: sign up / log in, dashboard, task list, task detail, new task, profile |
| Web API | Authentication, authorization, validation, business rules, persistence |
| Live updates | SignalR hub that tells the people who can see a task that it changed; the app then re-reads it ([ADR-0008](adr/0008-realtime-task-updates.md)) |
| SQL Server | Users, tasks, categories. Schema is generated from code by EF Core migrations |
| Serilog | Structured logs for requests, user activity and errors |

## Code organisation

The API is a single project organised **by technical responsibility**. Dependencies point inwards:
controllers depend on services, and services depend on the `AppDbContext`.

```
src/TaskManagement.Api/
├── Controllers/      Thin HTTP layer: routing, status codes, [Authorize]
├── Services/         Business logic (Auth, User, Task, Dashboard, Category, JWT, password hashing)
├── Security/         ICurrentUser (caller identity for services), token revocation check
├── DTOs/             Request/response contracts; entities are never returned directly
├── Entities/         EF Core entity classes + enums
├── Data/             AppDbContext, Fluent API configurations, migrations, startup seeding
├── Middleware/       GlobalExceptionHandler (errors -> ProblemDetails), security headers
├── Exceptions/       Typed application exceptions mapped to HTTP status codes
├── Extensions/       Service registration and ClaimsPrincipal helpers
├── Options/          Strongly typed configuration: JWT and rate limits are validated on startup;
│                     the admin seed is optional (the seeder logs a warning and skips it when unset)
└── Logging/          Source-generated log messages with stable EventIds
```

## Web app (frontend/)

A React 19 single-page app built with Vite and TypeScript (strict). It talks to the API only through
`src/api/client.ts`.

```
frontend/src/
├── api/          Fetch wrapper (token header, ProblemDetails -> ApiError, 401 -> sign out) + typed endpoints
├── auth/         Session storage, AuthProvider, useAuth, route guards (RequireAuth, RequireAdmin)
├── layout/       App shell: top navigation, mobile tab bar
├── scene/        The marble run: the plan of each move (marbles.ts), the canvas (stage.ts), rendered pictures
├── realtime/     Live updates: SignalR connection, useLiveUpdates (refetch on taskChanged), status badge
├── pages/        One folder per screen (auth, dashboard, tasks, profile, admin)
├── components/   Small shared pieces (Icon, Avatar, Marble, TextField, PasswordField, ThemeButton)
├── theme/        System / Light / Dark appearance
├── lib/          Pure helpers: validation that mirrors the API, formatting, safe redirects, task filters <-> URL
└── styles/       Design tokens (light-dark() colours), base and layout styles
```

```mermaid
sequenceDiagram
    participant U as User
    participant W as React app
    participant A as API
    U->>W: Opens /tasks (not signed in)
    W-->>U: Sign-in page (remembers /tasks)
    U->>W: Email + password
    W->>A: POST /api/auth/login
    A-->>W: { token, expiresAtUtc, user }
    W->>W: Save session in sessionStorage, set sign-out timer
    W-->>U: Back to /tasks
    W->>A: GET /api/... with Authorization: Bearer
    A-->>W: 401 (token revoked or expired)
    W->>W: Clear session and cached data
    W-->>U: Sign-in page: "Your session has ended"
```

| Concern | Implementation |
|---|---|
| Server state | TanStack Query: caching, refetch on focus, no retries for 4xx |
| Session | `sessionStorage`, validated on read, cleared on expiry or any `401` ([ADR-0007](adr/0007-frontend-session-and-csp.md)) |
| Page security | Strict CSP in the built `index.html`, no inlined assets, self-hosted fonts, `dangerouslySetInnerHTML` banned by lint |
| Forms | Client checks mirror the API's data annotations; server field errors are mapped back onto the fields |
| Accessibility | Labelled fields, `aria-invalid` + error text, skip link, visible focus, reduced-motion support |
| Appearance | System / Light / Dark through `color-scheme` and `light-dark()` tokens |
| Task filters | Kept in the address bar (`/tasks?status=Pending&priority=High`), so the dashboard can link to them and Back works. Unknown or malformed values are dropped, never sent on |
| Task board | One request per status column. Cards move by drag and drop, or by the menu on each card for keyboard and touch users. Only tasks the API marks `canChangeStatus` can move |
| Changes and conflicts | After any change the task, the lists and the dashboard are refetched. A `409` from the API is shown as "someone else changed this task", and the screen reloads it |
| Editing | Every task carries a `revision` that the API raises on each change. The form sends the revision it was opened on as `expectedRevision`, and the API refuses the save with `409` if the task has changed since. The same revision is the database concurrency token, so the check and the write cannot be split by another save. A task that arrives without a revision (for example from an older API during a rollout) is never saved from the form. An older API ignores `expectedRevision`, so the API and the web app are deployed, and rolled back, together |
| Profile | Name changes update the stored session, so the top bar shows the new name at once. A password change swaps in the new token the API returns; every other session is revoked. Password fields are cleared after a failed attempt, and a `429` disables the button until `Retry-After` has passed |
| Admin | Users and Categories tabs (`/admin?tab=categories`). The admin and the signed-in user get no Remove button, as the API refuses both. Removing a user or changing a category refetches tasks, assignee lists and the dashboard |
| Live updates | `useLiveUpdates` keeps one SignalR connection open while signed in. A `taskChanged` signal refetches the task lists, the dashboard and that task (batched over 250 ms); after each connect or reconnect everything is refetched. If the open task is deleted, its page says so. The top bar shows Live, Reconnecting or Offline. When the connection is lost, `GET /api/users/me` is checked so a revoked session signs out at once |
| Buttons by permission | Edit, Delete and status controls follow the `permissions` object the API sends with each task |

## Request pipeline

```mermaid
flowchart TB
    req[HTTP request] --> fwd[Forwarded headers<br/>only from ReverseProxy:KnownProxies]
    fwd --> rl[Serilog request logging<br/>records final status code]
    rl --> sh[Security headers<br/>CSP, nosniff, frame DENY, no-store]
    sh --> eh[Exception handler<br/>catches anything below]
    eh --> cors[CORS: React origin only]
    cors --> rate[Rate limiter<br/>auth endpoints: 10/min per IP]
    rate --> authn[Authentication<br/>validate JWT + token version in DB]
    authn --> authz[Authorization<br/>roles: Admin / User]
    authz --> mvc[Controller<br/>model validation -> 400]
    mvc --> svc[Service<br/>business rules, task visibility + permissions]
    svc --> ef[AppDbContext<br/>soft-delete filter + audit fields]
    ef --> sql[(SQL Server)]
```

## Data model

```mermaid
erDiagram
    USERS |o--o{ TASKS : "creates (CreatedByUserId)"
    USERS |o--o{ TASKS : "is assigned (AssignedToUserId)"
    CATEGORIES |o--o{ TASKS : "groups (CategoryId)"
    TASKS ||--o{ ACTIVITY_LOGS : "history (TaskItemId)"
    USERS |o--o{ ACTIVITY_LOGS : "performed by (UserId)"

    USERS {
        int Id PK
        nvarchar FullName
        nvarchar Email "unique among non-deleted"
        nvarchar PasswordHash "BCrypt"
        nvarchar Role "Admin | User"
        int TokenVersion "bumped to revoke tokens"
        datetime2 CreatedAt
        datetime2 UpdatedAt
        bit IsDeleted
        datetime2 DeletedAt
    }
    TASKS {
        int Id PK
        nvarchar Title
        nvarchar Description
        nvarchar Status "Pending | InProgress | Completed"
        nvarchar Priority "Low | Medium | High | Critical"
        datetime2 DueDate
        int CategoryId FK
        int AssignedToUserId FK
        int CreatedByUserId FK "optional: creator may be soft-deleted"
        datetime2 CompletedAt
        bit IsDeleted
    }
    CATEGORIES {
        int Id PK
        nvarchar Name "unique among non-deleted"
        nvarchar Description
        bit IsDeleted
    }
    ACTIVITY_LOGS {
        bigint Id PK
        int TaskItemId FK
        int UserId FK
        nvarchar Action "Created | Updated | StatusChanged | Assigned | Deleted"
        nvarchar Details "e.g. Priority: Medium -> High"
        datetime2 CreatedAt
    }
```

Every table except the append-only `ActivityLogs` inherits `CreatedAt`, `UpdatedAt`, `IsDeleted` and `DeletedAt` from `BaseEntity`.
Foreign keys use `NO ACTION` in the database and `ClientNoAction` in EF Core, because rows are never physically deleted (see
[ADR-0001](adr/0001-soft-delete.md)).

## Authentication flow

```mermaid
sequenceDiagram
    actor U as User
    participant W as React app
    participant A as API
    participant D as SQL Server

    U->>W: email + password
    W->>A: POST /api/auth/login
    A->>D: find active user by normalised email
    D-->>A: user (or none)
    A->>A: BCrypt verify password
    alt valid
        A-->>W: 200 { token, expiresAtUtc, user }
        W->>A: GET /api/users/me (Authorization: Bearer token)
        A->>A: validate signature, issuer, audience, lifetime
        A-->>W: 200 profile
    else invalid
        A-->>W: 401 "Invalid email or password." (same message for both cases)
    end
```

- **Registration** always creates the `User` role. The only `Admin` is seeded from configuration at startup.
- The token carries `sub` (user id), `email`, `name` and `role`.
- Register/login are rate limited per IP, so password guessing is throttled before BCrypt runs.
- A race between two registrations with the same email is caught by the unique index and returned as `409`.
- The token also carries `tv` (token version). After signature checks, the API compares `tv` and `role`
  with the database and rejects tokens of deleted users, changed roles or changed passwords
  ([ADR-0005](adr/0005-token-revocation.md)).

## Task authorization

```mermaid
flowchart LR
    q[Request for task id] --> v{Visible?<br/>Admin, creator<br/>or assignee}
    v -- no --> nf[404 Not Found<br/>id is not revealed]
    v -- yes --> a{Action}
    a -- read --> ok[200]
    a -- edit / delete --> c{Creator<br/>or Admin?}
    a -- change status --> s{Creator, assignee<br/>or Admin?}
    c -- no --> fb[403 Forbidden]
    s -- no --> fb
    c -- yes --> ok
    s -- yes --> ok
```

All rules live in `TaskService` ([ADR-0006](adr/0006-task-authorization.md)). Every `TaskDto` returns the
caller's `permissions`, so the UI never re-implements them. Every change writes an `ActivityLogs` row.

## Cross-cutting concerns

| Concern | Implementation |
|---|---|
| Error handling | `GlobalExceptionHandler` (`IExceptionHandler`) maps `AppException` subclasses to 400/401/403/404/409 and everything else to 500, always as RFC 7807 `ProblemDetails` with a `traceId`. `UseStatusCodePages` gives a ProblemDetails body to error responses that have none, such as the `401`/`403` from authentication and authorization and the `404` for unknown routes. |
| Validation | Data annotations on DTOs; `[ApiController]` returns `ValidationProblemDetails` (400) automatically. |
| Rate limiting | Fixed-window limiter per client IP on register/login (configurable, default 10/min). Rejections get `429` ProblemDetails with `Retry-After`. |
| Reverse proxy | `X-Forwarded-For` / `X-Forwarded-Proto` are applied only from the IPs in `ReverseProxy:KnownProxies`, one hop deep. The rate limiter then keys on the real client, **provided the proxy replaces the client's `X-Forwarded-For` or appends the address it observed** (README, "Quick start"); a proxy that passes the header on unchanged would let clients pick their own bucket. Likewise the proxy must set `X-Forwarded-Proto` from its own connection and terminate TLS itself, so the scheme the API sees is never a value the client chose. Empty by default: the headers are ignored. |
| Database access | In Docker the API connects as `taskora_app`, created by the `db-init` service with `db_datareader`, `db_datawriter` and `db_ddladmin` on `TaskManagementDb` only (enough for queries and startup migrations). `sa` is used only to create that login and for the health check. |
| Logging | Serilog (sinks wrapped in an async sink) with request logging; application events use `[LoggerMessage]` source-generated methods (EventIds 1xxx startup, 2xxx auth, 3xxx tasks and categories, 4xxx live updates, 9xxx errors). |
| Configuration and secrets | Options pattern with `ValidateOnStart`. Secrets come from user-secrets locally and environment variables in Docker/CI, never from source control. |
| Security headers | CSP `default-src 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`; HSTS outside development; Kestrel `Server` header disabled. |
| Live updates | `TaskHub` at `/hubs/tasks` (authenticated, listen-only, WebSockets with long-polling fallback). `TaskService` calls `ITaskNotifier` after each saved change, and the signal goes to the groups of the creator, the old and new assignee, and the admins. Password change and user removal close that user's connections through `IRealtimeConnections`. Details in [ADR-0008](adr/0008-realtime-task-updates.md) |
| Health | `/health/live` (process) and `/health/ready` (database reachable). |
| Code quality | .NET analyzers (Recommended) and code-style rules enforced at build time, warnings treated as errors, `dotnet format` checked in CI. |

## Testing strategy

| Level | Tooling | What it covers |
|---|---|---|
| Unit | xUnit, Moq, EF Core InMemory | Every service rule (task visibility, permissions, assignment, filters, sorting, paging, activity, dashboard maths), token issuing and revocation, seeding, soft delete, exception mapping |
| Integration | `WebApplicationFactory<Program>` | The real HTTP pipeline end to end: routing, validation, JWT auth, roles, revoked tokens, ProblemDetails, security headers |
| Web app | Vitest, Testing Library, jsdom | Validation, session storage, API client errors, sign-in/sign-up flows, route guards, shell and dashboard states |
| CI | GitHub Actions | Backend: format, Release build, tests, coverage. Frontend: audit, format, lint, type-check, tests with coverage, build |
