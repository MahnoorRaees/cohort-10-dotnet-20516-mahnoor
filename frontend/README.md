# Taskora web app

The React front end of the Task Management Tool. React 19, TypeScript (strict), Vite, React Router
and TanStack Query, with hand-written CSS design tokens.

## Run

```bash
npm ci
npm run dev        # http://localhost:5173, /api is proxied to http://localhost:5259
```

Start the API first (see the [root README](../README.md#run)).

## Scripts

| Script                            | What it does                                                         |
| --------------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                     | Dev server with hot reload                                           |
| `npm run build`                   | Type-check, then build to `dist/` (adds the Content-Security-Policy) |
| `npm run preview`                 | Serve the built app locally                                          |
| `npm run lint`                    | ESLint, warnings fail the run                                        |
| `npm run typecheck`               | `tsc --noEmit`                                                       |
| `npm run format` / `format:check` | Prettier                                                             |
| `npm test` / `test:coverage`      | Vitest with Testing Library                                          |

## Configuration

Copy `.env.example` to `.env.local` if you need to change anything. `.env*` files are git-ignored.

| Variable              | Default                 | Purpose                                                                                                                                                             |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`        | empty                   | API base URL when the app and the API are on different origins. It is also added to the CSP `connect-src`. Leave empty when the API is served from the same origin. |
| `VITE_DEV_API_TARGET` | `http://localhost:5259` | Where the dev server proxies `/api`                                                                                                                                 |

When the API runs on another origin, add the **web app's** origin (for example `https://tasks.example.com`)
to the API's `Cors:AllowedOrigins`. The API checks the origin of the page that sends the request.

## Structure

See [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md#web-app-frontend) for the folder map and the
sign-in flow, and [ADR-0007](../docs/adr/0007-frontend-session-and-csp.md) for how the session is
stored and protected.

## Security notes

- The JWT lives in `sessionStorage` only, is validated on every read and is cleared on expiry or any `401`.
- The production `index.html` carries a strict CSP (`script-src 'self'`, no inline or `data:` assets).
  When deploying, the web server should also send `frame-ancestors 'none'` and the other security headers.
- Raw HTML rendering (`dangerouslySetInnerHTML`) is blocked by lint.
- Role checks in the UI only hide screens. The API enforces every permission.
