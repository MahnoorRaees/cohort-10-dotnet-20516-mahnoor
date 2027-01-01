<img src="frontend/public/favicon.svg" alt="Taskora logo" width="72" />

# Task Management Tool

[![Backend CI](https://github.com/10pshine-cohort-10/cohort-10-dotnet-20516-mahnoor/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/10pshine-cohort-10/cohort-10-dotnet-20516-mahnoor/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/10pshine-cohort-10/cohort-10-dotnet-20516-mahnoor/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/10pshine-cohort-10/cohort-10-dotnet-20516-mahnoor/actions/workflows/frontend-ci.yml)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4)
![React 19](https://img.shields.io/badge/React-19-149ECA)
![EF Core 10](https://img.shields.io/badge/EF%20Core-10-512BD4)
![SQL Server](https://img.shields.io/badge/SQL%20Server-2022-CC2927)
![Coverage](https://img.shields.io/badge/line%20coverage-99%25-brightgreen)

A web-based task management system for organising, assigning and tracking tasks. It is built with
**ASP.NET Core (.NET 10)**, **Entity Framework Core**, **SQL Server** and **React.js** for the
10Pearls Shine program (Cohort 10, .NET Fullstack).

> **Reviewers:** start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (diagrams and code map) and
> the [Architecture Decision Records](docs/adr/README.md).

---

## Contents
- [Features](#features)
- [Demo video](#demo-video)
- [Screenshots](#screenshots)
- [Quick start (Docker, one command)](#quick-start-docker-one-command)
- [Local development](#local-development)
- [API endpoints](#api-endpoints)
- [Testing and quality](#testing-and-quality)
- [Project structure](#project-structure)
- [Roadmap](#roadmap)

## Features

**Available now**
- ✅ **Tasks**: create, edit, assign, change status, soft delete; priorities, categories and due dates
- 🔎 **Search, filters, sorting and pagination**: text search, status / priority / category / assignee /
  due-date range / overdue filters; sort by created, due date, priority (logical order), status or title
- 👥 **Ownership rules in one place**: users see only tasks they created or are assigned to (other
  tasks return `404`, so ids cannot be probed); only the creator or an Admin can edit or delete; the
  assignee can move the status. Each task tells the UI what the caller may do (`permissions`)
- 📊 **Dashboard statistics**: counts by status, priority and category, overdue / due today / due this
  week, completion rate. Users see their own numbers; the Admin sees everyone's
- 🕓 **Activity timeline** per task: created, edited (with old → new values), assigned, status changed
- 👤 **Profile**: update name, change password. Changing a password **signs out every other session**
- 🚪 **Token revocation**: every request checks the token against the database, so tokens of deleted
  users, demoted roles or changed passwords stop working at once
- 🧰 **Admin tools**: manage categories, list and soft-delete users
- 🪖 **Security headers** on every response (CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, `no-store`), HSTS outside development, no `Server` header
- 🔐 Registration and login with **JWT**, BCrypt password hashing (enhanced mode), and **Admin / User** roles
  (one Admin seeded from configuration; everyone who registers is a User)
- 🛡️ **Brute-force protection**: register/login rate limited per IP (10/min, then `429` with `Retry-After`)
- 🗑️ **Soft delete** everywhere (`IsDeleted` flag + global query filter). Nothing is physically removed
- 🧱 **Code-first database**: tables are created from code through EF Core migrations, no `CREATE TABLE` scripts
- 🚨 **Global exception handling**: consistent RFC 7807 `ProblemDetails` errors with trace ids
- 📝 **Structured logging** with Serilog (async console + daily rolling files) and source-generated log events
- ❤️ **Health checks**: `/health/live` and `/health/ready` (database)
- 🐳 **Docker Compose**: SQL Server + API with one command
- ✅ **CI on every pull request**: format check, build (warnings as errors), unit + integration tests, coverage report

**Web app (React 19 + TypeScript)**
- 🔑 **Sign in / create account** with live password rules, Show/Hide password, Caps Lock warning,
  server field errors shown on the right field, and a countdown when the API rate-limits sign-in
- 🔵 **The marble run**: the dashboard opens on a 3D marble run where every marble is a task. It waits at the
  top while pending, rolls down the track while in progress and lands in the bowl when completed; overdue
  tasks add a red marble. When a count changes, by you or by a teammate, the marble rolls to its new place.
  Each number is a link to those tasks, and the animation rests when the device asks for reduced motion
- 🧭 **App shell**: navigation on top (tab bar on phones), Admin-only links
- 📊 **Two dashboards, by role**. Both show status counts, completion rate, due today / next 7 days
  and tasks by priority (`/api/dashboard/stats`). On top of that:
  - **Admin dashboard** (`/api/dashboard/admin`, Admin only): what is overdue, rolling now and next to
    roll, with buttons to start or complete a task on the spot; people (admins / users, new in the last
    7 days), open tasks nobody owns, **workload per person** (open, in progress, overdue, done in 7 days,
    busiest first; each row opens that person's tasks) and the team's recent activity
  - **User dashboard** (`/api/dashboard/me`): assigned to me / created by me / done in 7 days, **Up next**
    (my open tasks: overdue first, then by due date and priority, each with a Start or Complete button) and
    recent activity on my tasks
- ⚡ **Live updates (SignalR)**: when someone creates, edits, moves or deletes a task you can see, your
  board, list, task page and dashboard update within a moment, without a reload. A badge in the top bar
  shows Live / Reconnecting / Offline. Only signals travel; the data is re-read through the API with every
  permission check ([ADR-0008](docs/adr/0008-realtime-task-updates.md))
- ✨ **Smart quick-add**: type one line such as `Send the report friday !high #Work`. A preview shows the
  title, due date (today, tomorrow, a weekday, `next week`, `in 3 days` or `2027-01-05`), priority and
  category before anything is saved
- 📤 **CSV export** of the tasks the current filters show (up to 5,000; UTF-8 for Excel; cells that would
  run as spreadsheet formulas are defused) and 📥 **CSV import** with a preview: every row is checked
  first, bad lines are listed and left out, and each task is created through the normal API with all
  its rules. An exported file imports as it is (up to 200 tasks, 512 KB)
- 🌗 **System / Light / Dark** appearance
- 🔒 **Session safety**: token in `sessionStorage` only, automatic sign-out on expiry or any `401`,
  strict Content-Security-Policy, self-hosted fonts, safe return-to-page after sign-in
  ([ADR-0007](docs/adr/0007-frontend-session-and-csp.md))

## Demo video

[![Taskora demo video, a project by Mahnoor Raees](docs/demo/poster.webp)](docs/demo/taskora-demo-english.mp4)

[Watch the demo](docs/demo/taskora-demo-english.mp4) (4:09): the whole app, recorded while running with sample
data, with voice-over and subtitles. If GitHub does not play the file, use **Download raw file** on its page.

The same demo is also available [in dark mode](docs/demo/taskora-demo-english-dark.mp4) (4:09).

## Screenshots

| Admin dashboard | User dashboard |
|---|---|
| ![Admin dashboard: the marble run, tasks to move along, team, workload per person and recent activity](docs/screenshots/dashboard-admin.webp) | ![User dashboard: the marble run, up next, recent activity and my work](docs/screenshots/dashboard-user.webp) |

| Kanban board | Smart quick-add |
|---|---|
| ![Kanban board with Pending, In progress and Completed columns](docs/screenshots/kanban.webp) | ![Quick add showing the parsed title, due date, priority and category](docs/screenshots/quick-add.webp) |

| Task detail and history | Admin: users |
|---|---|
| ![Task detail with status, due date, people and the activity history](docs/screenshots/task-detail.webp) | ![Admin page listing users with their role](docs/screenshots/admin-users.webp) |

| Sign in | Phone, dark mode |
|---|---|
| ![Sign-in page beside the marble run](docs/screenshots/login.webp) | <img src="docs/screenshots/phone-dark.webp" alt="User dashboard on a phone in dark mode" width="300"> |

The screenshots use sample data. A walk-through for a live demo is in [docs/DEMO.md](docs/DEMO.md).

## Quick start (Docker, one command)

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
cp .env.example .env        # then edit the values
docker compose up --build
```

In `.env`, use only letters, digits and `! @ % _ - .` in every value (passwords and the JWT key
included) and write the values unquoted. `.env.example` explains why other characters break.

| URL | What |
|---|---|
| http://localhost:8080/scalar | Interactive API explorer |
| http://localhost:8080/health/ready | Readiness check |

Log in with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` you set in `.env`, or register a new user.

The admin account is created from those values only on the first start, when the database is empty.
The database lives in a Docker volume, so it survives `docker compose down` and later edits to `.env` do
not change the existing admin: keep signing in with the values from the first start. To give the admin a
new password and keep your data, set the new `ADMIN_PASSWORD` and `ADMIN_RESET_PASSWORD=true` in `.env`,
run `docker compose up -d api` once, then set `ADMIN_RESET_PASSWORD` back to `false` and run the same
command again (see
[Configure secrets](#configure-secrets-one-time)). `docker compose down -v` also starts over, but it deletes
every record.

The API does not connect as `sa`. On every `docker compose up`, the short-lived `db-init` service
creates (or updates) a login named `taskora_app` with the password in `APP_DB_PASSWORD`. That login can
read, write and migrate `TaskManagementDb` only: it is not a server administrator and cannot reach other
databases. `sa` is used only by `db-init` and the health check. Unlike `SA_PASSWORD`, you can change
`APP_DB_PASSWORD` in `.env` at any time. After editing `.env`:

```bash
docker compose up -d --force-recreate db-init api
docker compose run --rm --no-deps --entrypoint bash db-init -c \
  'SQLCMDPASSWORD="$APP_DB_PASSWORD" /opt/mssql-tools18/bin/sqlcmd -C -b -S sqlserver,1433 -U taskora_app -d TaskManagementDb -Q "SELECT 1" -o /dev/null' \
  && echo "taskora_app accepts the new password."
```

The first command sets the login to the new value and starts a new API process, which opens new
connections with it. The second opens a fresh connection as `taskora_app` with the value from `.env`,
so it proves the new password itself (an API that is already running could still look healthy on
connections it opened earlier). When it prints `taskora_app accepts the new password.`, check that
http://localhost:8080/health/ready reports `Healthy`. If either step fails, put the old value back in
`.env` and run both commands again: `db-init` sets the login back to it. If you also run the API on your
machine (see [Local development](#local-development)), set its connection string again with the new
password, because user-secrets keep the old one; then restart it, so it drops its old connections, and
check `/health/ready` there too.

Two more things to know about `.env`:

- **`SA_PASSWORD` is also set only once.** Before you change it: if an API on your machine still connects
  as `sa` (an older setup), switch it to `taskora_app` first, as in [Local development](#local-development).
  SQL Server stores the `sa` password in the volume when the volume is first
  created. If you change it in `.env` later, the health check and the API use the new value, the database
  still expects the old one, and the API never starts. Keep the original value, or change the password
  inside SQL Server first, while `.env` still holds the old one, and only then edit `.env`:

  ```bash
  read -rs NEW_SA_PASSWORD   # type the new password (same allowed characters); it is not shown or saved
  export NEW_SA_PASSWORD     # passed to the container by name below, so it is never on a command line
  docker compose exec -e NEW_SA_PASSWORD sqlserver bash -c \
    'SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -Q "ALTER LOGIN sa WITH PASSWORD = N'\''\$(NEW_SA_PASSWORD)'\''"' \
    && echo "Password changed. Now update SA_PASSWORD in .env."
  ```

  Keep the new password somewhere safe (for example a password manager) before you run this. Neither
  password appears in any process's arguments: `sqlcmd` reads the current one from `SQLCMDPASSWORD` and
  the new one from the `NEW_SA_PASSWORD` environment variable.

  Only when it prints `Password changed.`, put the new value in `.env`, run `docker compose up -d`, and
  then `unset NEW_SA_PASSWORD`. Any error (for example a password that does not meet SQL Server's rules)
  leaves the old password in place, so keep `.env` as it is and try again.

  If the command was interrupted, or you are not sure whether it ran, ask SQL Server which password it
  has now, in the same terminal:

  ```bash
  docker compose exec -e NEW_SA_PASSWORD sqlserver bash -c '
    check() { SQLCMDPASSWORD="$1" /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -Q "SELECT 1" -o /dev/null; }
    if check "$NEW_SA_PASSWORD"; then echo "The new password is active."
    elif check "$MSSQL_SA_PASSWORD"; then echo "The old password is still active."
    else echo "Could not confirm either password."; fi'
  ```

  It tries both passwords and reports only what one of them proved. If the new one is active, put it in
  `.env`; if the old one is, keep `.env` as it is. `Could not confirm either password.` (or no output at
  all) proves nothing: SQL Server may still be starting or not running. Check `docker compose ps`, wait
  until `sqlserver` is running, and run the check again. Do not delete the volume to recover: that also
  deletes every record in it.
- **Your shell wins over `.env`.** Compose uses a variable exported in your terminal before the one in
  `.env`. If an old `SA_PASSWORD` or `JWT_KEY` is exported, edits to `.env` have no effect, and an exported
  `ADMIN_RESET_PASSWORD=true` keeps the recovery switch on (it resets each new password only once,
  but it should be off). This prints
  only the names of any that are set, never their values:

  ```bash
  env | grep -E '^(SA_PASSWORD|APP_DB_PASSWORD|JWT_KEY|ADMIN_EMAIL|ADMIN_PASSWORD|ADMIN_RESET_PASSWORD)=' | cut -d= -f1
  ```

  `unset` each name it prints, or open a new terminal, before `docker compose up`.

This setup is for local development. The API (8080) and SQL Server (1433) listen on `127.0.0.1` only,
so other machines on the network cannot reach them, and the API speaks plain HTTP. To expose it, put a
reverse proxy with TLS in front of it instead of changing the port bindings.

Behind a proxy, every request reaches the API from the proxy's address, so all clients would share one
login rate-limit bucket. Tell the API which proxy to trust, and it then reads the real client address and
scheme from the proxy's `X-Forwarded-For` / `X-Forwarded-Proto` headers:

```yaml
# docker-compose.yml, under api: environment: (use your proxy's IP address as the API sees it)
ReverseProxy__KnownProxies__0: 10.0.0.5
```

Only the listed addresses are trusted, and only the last hop is used. That protects you only if your
proxy **sets** the header itself: it must either replace any `X-Forwarded-For` the client sent, or append
the address it saw the client connect from (nginx: `proxy_set_header X-Forwarded-For
$proxy_add_x_forwarded_for;`, which appends). A proxy that passes the client's header on unchanged lets
every request choose its own address and rate-limit bucket. The same goes for `X-Forwarded-Proto`: the
proxy must set it from its own connection (nginx: `proxy_set_header X-Forwarded-Proto $scheme;`), never
pass on a value the client sent, and must itself accept HTTPS only (redirect plain HTTP to HTTPS). With
no proxy listed (the default) the headers are ignored. A value that is not an IP address stops the API at
startup.

## Local development

### Prerequisites
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- SQL Server: Express/Developer on Windows, or only the database from Docker. For Docker, first create
  `.env` as in the [Quick start](#quick-start-docker-one-command), then start SQL Server and create the
  `taskora_app` login, and wait for that to finish:

  ```bash
  docker compose up -d db-init && docker compose wait db-init && echo "The taskora_app login is ready."
  ```

  Go on only when it prints `The taskora_app login is ready.` If it does not, `docker compose logs db-init`
  shows why (for example an `APP_DB_PASSWORD` that does not meet SQL Server's password rules). Then use
  `APP_DB_PASSWORD` in the connection string below.

  This sets the login's password to the `APP_DB_PASSWORD` in `.env`. If the Docker API is also running
  and you changed that value, run `docker compose up -d` instead, so the Docker API gets the new value
  too, and check both APIs' `/health/ready` (the steps for changing `APP_DB_PASSWORD` are in the
  [Quick start](#quick-start-docker-one-command)).

### Configure secrets (one time)

Secrets are kept in [.NET user-secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets)
and are never committed. Run from `backend/`:

```bash
dotnet user-secrets set "Jwt:Key" '<random string, at least 32 characters>' --project src/TaskManagement.Api
dotnet user-secrets set "AdminSeed:Email" 'admin@yourdomain.com' --project src/TaskManagement.Api
dotnet user-secrets set "AdminSeed:Password" '<StrongAdminPassword1>' --project src/TaskManagement.Api
```

If the admin can no longer log in (for example because its password is longer than the 128 characters
login accepts), set a new `AdminSeed:Password` and start the API once with the recovery switch, then
remove it again:

```bash
dotnet user-secrets set "AdminSeed:ResetPassword" 'true' --project src/TaskManagement.Api
dotnet run --project src/TaskManagement.Api --launch-profile http    # resets the password, then stop it
dotnet user-secrets remove "AdminSeed:ResetPassword" --project src/TaskManagement.Api
```

Only the admin whose email matches `AdminSeed:Email` is changed, and all of its tokens are revoked. With Docker Compose, set
`ADMIN_RESET_PASSWORD=true` (and the new `ADMIN_PASSWORD`) in `.env`, run `docker compose up -d api`
once, then set it back to `false` and run `docker compose up -d api` again. A running container keeps the
values it was created with, so editing `.env` alone does not turn the switch off.

Each configured password is applied **once**. If the switch is left on, later restarts change nothing and
log a warning, so a password the admin chooses afterwards in the app is kept. To reset again, configure a
different password.

The default connection string uses Windows authentication against `localhost`. For SQL authentication
(e.g. SQL Server in Docker), override it:

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" 'Server=localhost,1433;Database=TaskManagementDb;User Id=taskora_app;Password=<APP_DB_PASSWORD from .env>;TrustServerCertificate=True' --project src/TaskManagement.Api
```

If you use the Docker database and set this up earlier with `User Id=sa`, run the command above to
replace it: the API should not connect as `sa`, and that saved value stops working when the `sa` password
changes. The `taskora_app` login exists only in the Docker database (`db-init` creates it). On your own
SQL Server, keep your current connection string, or first create a login with the same rights there
(`db_datareader`, `db_datawriter` and `db_ddladmin` on `TaskManagementDb`, as in
`docker/db-init/create-app-login.sql`), then point the connection string at it.

Keep every value in single quotes, as above, so the shell does not expand `$` or `!` in it. Use the
same characters as in `.env` (letters, digits and `! @ % _ - .`) for the JWT key and the passwords;
then no value needs escaping. A password with other characters, such as an apostrophe or `;`, would
need escaping twice: once for the shell and once inside the connection string. Avoid that: give the SQL
login a password that follows these rules, or keep the default Windows authentication, which needs no
password at all.

### Run

```bash
cd backend
dotnet run --project src/TaskManagement.Api --launch-profile http
```

The API applies pending migrations and seeds the admin on startup. Open `http://localhost:5259/scalar`,
or use the ready-made requests in `src/TaskManagement.Api/TaskManagement.Api.http`.

### Run the web app

Requires [Node.js 22](https://nodejs.org/). With the API running on `http://localhost:5259`:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` and sign in with the admin account you configured, or create a new account.
The dev server forwards `/api` to the API, so no CORS setup is needed locally. See
[frontend/README.md](frontend/README.md) for scripts and configuration.

### Database migrations

```bash
cd backend
dotnet tool restore
dotnet ef migrations add <MigrationName> -p src/TaskManagement.Api -o Data/Migrations
dotnet ef database update -p src/TaskManagement.Api
```

## API endpoints

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register (always role `User`); returns a JWT |
| POST | `/api/auth/login` | — | Log in; returns a JWT |
| GET | `/api/users/me` | Bearer | Current user's profile |
| PUT | `/api/users/me` | Bearer | Update display name |
| POST | `/api/users/me/password` | Bearer | Change password; old tokens are revoked, a new token is returned |
| GET | `/api/users?search=` | Admin | List users (e.g. to choose an assignee) |
| DELETE | `/api/users/{id}` | Admin | Soft-delete a user and sign them out everywhere |
| GET | `/api/tasks` | Bearer | List visible tasks. Query: `search`, `status`, `priority`, `categoryId`, `assignedToUserId` (Admin), `dueFrom`, `dueTo`, `overdue`, `sortBy`, `sortDirection`, `page`, `pageSize` (1–100) |
| GET | `/api/tasks/export` | Bearer | CSV of the visible tasks matching the same filters and sort as the list (paging ignored, at most 5,000 rows; `X-Export-Truncated` says if more matched) |
| GET | `/api/tasks/{id}` | Bearer | Task detail, including the caller's `permissions` |
| POST | `/api/tasks` | Bearer | Create a task (Users can only assign to themselves) |
| PUT | `/api/tasks/{id}` | Creator / Admin | Update every field; `409` if another request changed or deleted the task while this one was being processed |
| PATCH | `/api/tasks/{id}/status` | Creator / Assignee / Admin | Change status only (Kanban); `409` in the same case as `PUT` |
| DELETE | `/api/tasks/{id}` | Creator / Admin | Soft delete |
| GET | `/api/tasks/{id}/activity` | Bearer | Activity timeline, newest first |
| GET | `/api/dashboard/stats` | Bearer | Dashboard numbers (own tasks; all tasks for Admin) |
| GET | `/api/dashboard/admin` | Admin | Team overview: user counts, unassigned open tasks, workload per person, recent activity |
| GET | `/api/dashboard/me` | Bearer | The caller's own work: open assigned / created counts, done in 7 days, up next, recent activity |
| GET | `/api/categories` | Bearer | All categories |
| POST / PUT / DELETE | `/api/categories[/{id}]` | Admin | Manage categories (names are unique, case-insensitive) |
| WS | `/hubs/tasks` | Bearer (header, or `access_token` query on this path only) | SignalR hub for live updates: receives `taskChanged { taskId, kind }` for tasks the user can see |
| GET | `/health/live` | — | Process is running |
| GET | `/health/ready` | — | Database is reachable |
| GET | `/api/health` | — | Original JSON health endpoint (`{ status, timeUtc }`), kept for existing monitors; prefer `/health/live` |

API errors are always `application/problem+json`, including `401` (missing, expired or revoked token),
`403` (wrong role) and `404` for unknown routes. The `/health/*` endpoints are the exception: they return
the plain health status, e.g. `Healthy` or `Unhealthy`:

```json
{
  "title": "Conflict",
  "status": 409,
  "detail": "An account with this email already exists.",
  "instance": "/api/auth/register",
  "traceId": "00-6c1f...-01"
}
```

## Testing and quality

```bash
cd backend
dotnet test                                                     # unit + integration tests
dotnet test --settings coverage.runsettings --collect:"XPlat Code Coverage"   # with coverage
dotnet format --verify-no-changes                               # style check (same as CI)
```

```bash
cd frontend
npm run lint && npm run typecheck && npm test   # web app checks (same as CI)
npm run test:coverage                            # with coverage
```

```bash
docker compose -f docker-compose.sonar.yml up -d   # local SonarQube on http://localhost:9000
SONAR_TOKEN=<analysis token> ./scripts/sonar-scan.sh   # analyse API + web app with coverage
```

First-time SonarQube setup (admin password, token) is in
[CONTRIBUTING.md](CONTRIBUTING.md#code-quality-sonarqube).

| Practice | How |
|---|---|
| Unit tests | xUnit + Moq + EF Core InMemory: every service rule (visibility, permissions, assignment, filters, sorting, paging, activity, dashboard maths), token issuing and revocation, seeding, soft delete, exception mapping |
| Web app tests | Vitest + Testing Library: validation, session storage, API client errors, sign-in/sign-up flows, route guards, shell and dashboard |
| Integration tests | `WebApplicationFactory`: the real HTTP pipeline (validation, JWT, roles, revoked tokens, ProblemDetails, security headers) |
| End-to-end check | Every endpoint exercised against a real SQL Server 2022 before each pull request |
| Static analysis | .NET analyzers (Recommended set) + `.editorconfig`, **warnings are errors**; ESLint (`strict` rules) for the web app |
| SonarQube | Both projects pass the default *Sonar way* quality gate with **0 bugs, 0 vulnerabilities, 0 security hotspots, 0 code smells, 0% duplication** and A ratings; test coverage about 91% (API) and 89% (web app) |
| Reproducible builds | NuGet lock files; CI and Docker restore in locked mode |
| CI | GitHub Actions. Backend: format, build, test, coverage summary, Docker image build. Frontend: dependency audit, format, lint, type-check, tests with coverage, build |

## Project structure

```
.
├── .github/                  CI workflow, pull request template
├── backend/
│   ├── src/TaskManagement.Api/      ASP.NET Core Web API  (see docs/ARCHITECTURE.md)
│   ├── tests/TaskManagement.Tests/  Unit + integration tests
│   ├── Dockerfile
│   └── Directory.Build.props        Shared build + analyzer settings
├── frontend/                 React 19 + Vite + TypeScript web app (see frontend/README.md)
├── docs/
│   ├── ARCHITECTURE.md       Diagrams: system, pipeline, ER model, auth flow
│   ├── DEMO.md               Step-by-step demo script with sample data
│   ├── demo/                 Demo videos, light and dark
│   ├── screenshots/          Images used in this README
│   └── adr/                  Architecture Decision Records
├── scripts/
│   ├── sonar-scan.sh         SonarQube analysis for both projects
│   └── demo-seed.mjs         Sample users and tasks for a local demo (docs/DEMO.md)
├── docker-compose.yml
├── docker-compose.sonar.yml  Local SonarQube server
└── CONTRIBUTING.md           Branching, commits, PR checklist
```

## Roadmap

- [x] Project setup, logging, global exception handling
- [x] Database schema with soft delete (EF Core code-first)
- [x] Authentication and authorization (JWT, Admin/User)
- [x] CI pipeline, Docker Compose, integration tests, architecture docs
- [x] Task management API: CRUD, assignment, priorities, categories, due dates, search/filter/pagination
- [x] Dashboard statistics (per user; all users for Admin) and activity log
- [x] Profile and password change with token revocation, admin user management, security headers
- [x] React foundation: design system, app shell, sign up/log in, dashboard, CI for the web app
- [x] React screens: task list and Kanban board, task detail, new task, profile, admin
- [x] SonarQube analysis (local server, one script for both projects, quality gate passed)
- [x] Real-time updates with SignalR
- [x] Separate Admin and User dashboards
- [x] Smart quick-add (natural-language task entry), CSV export and import
