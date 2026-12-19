# Contributing

## Branching

`main` is always releasable. All work happens on short-lived branches and reaches `main` through a pull request.

| Prefix | Use for | Example |
|---|---|---|
| `feature/` | New functionality | `feature/task-management` |
| `fix/` | Bug fixes | `fix/login-error-message` |
| `chore/` | Tooling, config, dependencies | `chore/update-packages` |
| `docs/` | Documentation only | `docs/architecture` |

New work starts on a new branch right away. It does not wait for the previous pull request to be merged.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/): `<type>: <short summary>`, written in the imperative mood.

```
feat: add task assignment endpoint
fix: return 404 when task does not exist
test: cover soft delete of categories
docs: document authentication flow
chore: bump EF Core to 10.0.x
ci: cache NuGet packages
```

## Before opening a pull request

Run the same checks as CI (from `backend/`):

```bash
dotnet restore --locked-mode
dotnet format --no-restore --verify-no-changes
dotnet build --configuration Release
dotnet test
```

If the pull request adds or changes a migration, also apply it to a real SQL Server (CI tests use an
in-memory database and do not run migrations). Set up the SQL Server and the connection string as in the
README's [Local development](README.md#local-development) section first.

Use a **fresh, throwaway database** where the new or edited migration has not been applied yet. EF Core
records applied migrations by ID, so re-running `database update` on a database that already has an
edited migration skips it and tests nothing. Give the check its own database name, so it targets a new
database and not your existing one. In one Bash terminal (on Windows, Git Bash), from `backend/`:

```bash
# A name that is practically unique: the time plus 48 random bits (12 hex characters).
CHECK_DB="TaskManagementDb_Check_$(date +%Y%m%d%H%M%S)_$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
echo "$CHECK_DB"
dotnet tool restore
```

Every step below uses this one `$CHECK_DB`, so the check creates, migrates and deletes only its own
database. Two runs would pick the same name only if they started in the same second and drew the same
48 random bits, which is negligible in practice (not a strict guarantee). Then run the command that
matches your SQL Server. With the Docker database (SQL authentication):

```bash
(
  read -rs SA_PASSWORD_NOW   # type the current sa password; it is not shown or saved
  export ConnectionStrings__DefaultConnection="Server=localhost,1433;User Id=sa;Password=$SA_PASSWORD_NOW;TrustServerCertificate=True;Database=$CHECK_DB"
  dotnet ef database update -p src/TaskManagement.Api
)
```

This uses `sa`, because the check creates and drops its own database, which the API's `taskora_app`
login is not allowed to do. Type the password SQL Server has now: the value the volume was first created
with, or the new one if you changed it with the README's password-change steps (which also tell you to
put it in `.env`). The connection string goes to `dotnet ef` through an environment variable, which
overrides `appsettings.json` and user-secrets, so the password never appears on a command line where
other processes could read it. The parentheses run these steps in a subshell: the password and the
connection string disappear when it ends, and any `ConnectionStrings__DefaultConnection` your terminal
already had is left as it was.

The migration runs as `sa` on the same SQL Server that holds `TaskManagementDb`. The new database name
decides where it starts, but `sa` could reach other databases too, so read the migration first: it must
not name any other database. To keep your data fully apart from migration code under review, run the
check against a separate, throwaway SQL Server container instead of the Compose one.

With a local SQL Server and Windows authentication (the README default; change `Server=` if your
instance has another name, e.g. `localhost\SQLEXPRESS`):

```bash
dotnet ef database update -p src/TaskManagement.Api \
  --connection "Server=localhost;Trusted_Connection=True;TrustServerCertificate=True;Database=$CHECK_DB"
```

In the SQL authentication steps, `read -rs` takes the password exactly as typed, so characters such as
`$` or `!` in it are not expanded. Use the characters that `.env.example` allows (letters, digits and
`! @ % _ - .`), so the value Compose gives SQL Server is the same one these steps send.

Then delete that database, in the same terminal so `$CHECK_DB` still holds its name. With the Docker
database (the password is read inside the container, so you do not type it):

```bash
docker compose exec -e CHECK_DB="$CHECK_DB" sqlserver bash -c \
  'SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -Q "DROP DATABASE IF EXISTS [$CHECK_DB]"'
```

`SQLCMDPASSWORD` is read by `sqlcmd`, so the password is not on its command line, where other
processes in the container could see it.

With a local SQL Server, drop the database named in `$CHECK_DB` (`echo "$CHECK_DB"`) in SQL Server
Management Studio.

Then:
1. Fill in the pull request template.
2. Comment `@coderabbitai review` if the automated review did not start.
3. Resolve every **Critical/High** finding (and preferably the minor ones) before requesting mentor review.
4. Run the [SonarQube scan](#code-quality-sonarqube) and make sure the quality gate passes.

## Code quality: SonarQube

Run SonarQube before asking for a mentor review, and fix every new issue. The quality gate must pass.

**One-time setup.** Start the local server (it listens on `127.0.0.1` only):

```bash
docker compose -f docker-compose.sonar.yml up -d
```

When the container is `healthy` (`docker ps`), open <http://localhost:9000>, sign in as `admin` /
`admin` and choose a new password when asked. Then create a token under **My Account → Security →
Generate Tokens** (type *Global Analysis Token*). Keep the token in a password manager: never commit
it, paste it into an issue, or put it in `.env`.

**Each scan**, from the repository root in Bash (on Windows, Git Bash). `read -rs` keeps the token out
of the screen and the shell history:

```bash
read -rs SONAR_TOKEN && export SONAR_TOKEN
./scripts/sonar-scan.sh            # both projects; or: backend / frontend
unset SONAR_TOKEN
```

The script runs the tests with coverage first, then uploads the results. Open
<http://localhost:9000/dashboard?id=taskora-backend> and `?id=taskora-frontend` to see them.
Migrations are excluded from analysis (generated code), and `Program.cs` from coverage (it is wiring,
covered by the integration tests through the real pipeline). Web-app settings are in
`frontend/sonar-project.properties`.

Stop the server with `docker compose -f docker-compose.sonar.yml down` (add `-v` to delete its data).

## Coding guidelines

- Async all the way: no `.Result` / `.Wait()`; pass `CancellationToken` through.
- Guard constructor and public method arguments (`ArgumentNullException.ThrowIfNull`).
- Depend on interfaces and register them in DI; never `new` up services.
- Return DTOs, never entities. Throw `AppException` subclasses for expected errors.
- Log with the `LogMessages` source-generated methods. Never log passwords, tokens or other secrets.
- Every new behaviour comes with tests.
