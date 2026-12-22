# ADR-0007: Keep the web session in sessionStorage and lock the page down with a CSP

**Status:** Accepted

## Context
The API issues a bearer JWT in the response body of sign-in and sign-up
([ADR-0002](0002-jwt-authentication.md)). The React app has to keep that token somewhere between
page loads and send it on every request. The usual places all have a cost:

| Option | Survives refresh | Readable by injected script | Sent automatically (CSRF) |
|---|---|---|---|
| Memory only | No | Yes, while the page runs | No |
| `localStorage` | Yes, forever, in every tab | Yes | No |
| `sessionStorage` | Yes, until the tab closes | Yes | No |
| `HttpOnly` cookie | Yes | No | Yes, so CSRF protection is needed |

An `HttpOnly` cookie would need the API to change how it issues and reads tokens, plus CSRF
protection. That can come later; the frontend should be safe without it.

## Decision
- The token, its expiry and the user are kept in **`sessionStorage`** (`src/auth/session.ts`). A
  refresh keeps the user signed in; closing the tab normally ends the session; nothing is stored in
  `localStorage` (only the theme choice is). There are two browser exceptions: a window that the
  page opens with an opener (for example `window.open`) starts with a copy of the session, and some
  browsers bring a closed tab's session back when that tab is restored. In both cases the token
  still expires on time and the server can still revoke it ([ADR-0005](0005-token-revocation.md)).
- The stored value is **validated on every read**: malformed data, an unknown role or an expired token
  is discarded.
- The app **signs out on the dot** when the token expires, and whenever the API answers `401`
  (the API revokes tokens on password change or user removal, see [ADR-0005](0005-token-revocation.md)).
  On start-up a stored session is confirmed once with `GET /api/users/me`.
- Requests send the token only in the `Authorization` header, with `credentials: 'omit'` and
  `referrerPolicy: 'no-referrer'`.
- Because a token in web storage is readable by any script on the page, **script injection is
  closed off**:
  - The production build adds a strict **Content-Security-Policy**: `script-src 'self'`, `style-src 'self'`,
    `connect-src` limited to the app and the API origin, no `data:` assets (`assetsInlineLimit: 0`),
    `object-src 'none'`. Fonts are self-hosted, so the page loads nothing from third parties.
  - ESLint forbids `dangerouslySetInnerHTML`, so every value is rendered through React's escaping.
- After sign-in the user returns to the page that asked for it, but only to **same-site paths**
  (`src/lib/redirect.ts`), so a crafted link cannot redirect elsewhere.
- Role checks in the UI only hide screens; the API enforces every rule itself
  ([ADR-0006](0006-task-authorization.md)).

## Consequences
- A user has to sign in again in each new tab they open, apart from the two exceptions above. That
  is acceptable for a work tool and limits how long a token sits on the device.
- `frame-ancestors` cannot be set from a `<meta>` tag. The web server that hosts the built app must
  send `Content-Security-Policy: frame-ancestors 'none'` (and the other security headers) when the
  app is deployed.
- Moving to an `HttpOnly` refresh-token cookie later only changes `session.ts` and the API client.
