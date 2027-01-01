# Demo guide

A 10-minute walk-through of Taskora with sample data. It shows every feature in an order that tells
one story: an admin plans the work, a user does it, and both see it change live.

## 1. Start the app with sample data

1. Start the stack as in the README ([Quick start](../README.md#quick-start-docker-one-command) or
   [Local development](../README.md#local-development)), on an **empty** database.
2. Add the sample people and tasks. The script uses only the public API, so every rule applies. It
   refuses any API that is not on `localhost`.

   ```bash
   read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD   # the admin password from .env or user secrets
   read -rs DEMO_PASSWORD && export DEMO_PASSWORD     # any password (8+ characters) for the sample users
   ADMIN_EMAIL=<admin email> API_URL=http://localhost:5259 node scripts/demo-seed.mjs
   ```

   With Docker Compose, the API is on `http://localhost:8080`.

   It creates four users (`sara@demo.test`, `bilal@demo.test`, `hina@demo.test` and
   `usman@demo.test`, all with `DEMO_PASSWORD`), four categories and 13 tasks in every status.
   Running it again changes nothing.

3. Start the web app with `npm run dev` in `frontend/` (with the Docker API, set
   `VITE_DEV_API_TARGET=http://localhost:8080` first). Open `http://localhost:5173` in **two
   browser windows**: a normal one for the admin and a private one for Sara. The session lives in
   each tab, so the two windows stay signed in as different people.

## 2. The script

| # | Who | Do | Point out |
|---|---|---|---|
| 1 | — | Open the sign-in page. Press **Create account** and try a short password. | Validation on both sides. Everyone who registers is a **User**; there is one seeded Admin. Sign-in is rate limited (10 per minute per IP). |
| 2 | Admin | Sign in. Press **Complete** on a task under *Rolling now*. | **Admin dashboard**: every marble is a task, and the completed one rolls into the bowl. Below it: team stats, open tasks with no owner, workload per person (busiest first), recent activity across the team. |
| 3 | Admin | Click **Sara Ali** in Workload. | The task list opens filtered to her tasks. Filters live in the URL, so a filtered view can be shared. |
| 4 | Sara | Sign in, in the second window. | **My dashboard**: only her own work, **Up next** with the most urgent first, and no team data. |
| 5 | Admin | On **Tasks**, type `Review the sprint demo friday !high #Development` in Quick add, choose nothing else and press **Add**. Then open the task, press **Edit** and assign it to Sara. | Quick add shows how it reads the line before saving. Editing records each change in the history. |
| 6 | Sara | Watch her window. | The task appears without a reload (SignalR), and the **Live** dot shows the connection. |
| 7 | Sara | Open **Tasks**, Board view. Drag *Review the sprint demo* to **In progress**. | Kanban board. The admin's board updates by itself, and on the admin's dashboard a marble rolls out of the queue. |
| 8 | Sara | Open the task. | Detail page with the full **activity history**: who created, assigned and moved it, with old and new values. Sara can change the status of a task assigned to her, but cannot delete it, because she did not create it. |
| 9 | Sara | Open `/admin` in the address bar. | Not available: the Admin pages and the `/api/dashboard/admin` endpoint return **403** for a User. |
| 10 | Admin | On **Tasks**, filter by a status and press **Export CSV**. Open the file in a spreadsheet. | Only the filtered tasks; no email addresses; a title that starts with `=` stays text (CSV-injection guard). |
| 11 | Admin | Press **Import CSV** and choose the file you exported. | Every row is checked first. Rows with a past due date are listed with the reason and left out; the rest are created through the API. |
| 12 | Admin | **Admin → Users**: remove Usman. **Admin → Categories**: add one. | Soft delete: Usman is signed out everywhere at once and his data stays in the database. |
| 13 | Sara | **Profile**: change the password. | Every older session of hers stops working (token revocation). |
| 14 | — | Switch to dark mode (the screen icon) and narrow the window to phone size. | System, light and dark themes; the navigation becomes a bottom bar. |

## 3. Behind the scenes (if asked)

- **API docs**: `/scalar` on the API (`http://localhost:5259/scalar`, or port 8080 with Docker) lists and runs every endpoint.
- **Code and decisions**: [ARCHITECTURE.md](ARCHITECTURE.md) and the [ADRs](adr/README.md).
- **Quality**: `dotnet test` and `npm test`; SonarQube with `scripts/sonar-scan.sh` (quality gate
  passed, 0 issues).
- **Database**: tables come only from EF Core migrations. Deleted rows keep `IsDeleted = 1` and are
  hidden by a global query filter.
- **Logs**: Serilog writes structured logs to the console and to `logs/` (rolling daily files).

## 4. Reset

To start again, drop the database (or remove the Docker volume with `docker compose down -v`), start
the API so it runs the migrations and seeds the admin, and run the seed script again.
