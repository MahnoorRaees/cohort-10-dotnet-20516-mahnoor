# ADR-0008: Push "task changed" signals over SignalR, and re-read data through the API

**Status:** Accepted

## Context
When one person changes a task, everyone else who can see it should see the change without
reloading: the creator, the assignee and the admins. The rules for who may see a task live in
`TaskService` ([ADR-0006](0006-task-authorization.md)). A second copy of those rules in a push
channel would drift from the first, and a leak there would be hard to spot.

Browsers cannot set an `Authorization` header on a WebSocket, so the token has to reach the hub some
other way. A live connection also outlives the request that opened it, so token revocation
([ADR-0005](0005-token-revocation.md)) must reach open connections too.

## Decision
- **One hub, `/hubs/tasks`, listen-only.** It requires an authenticated user and has no methods that
  clients can call. Incoming messages are capped at 1 KB.
- **Signals, not data.** After a task is created, edited, moved or deleted, the API sends
  `taskChanged { taskId, kind }`. Each client then re-reads its lists, the dashboard and that task
  through the normal endpoints, where every visibility rule is applied again. A message can therefore
  reveal at most the id of a task the recipient could already see.
- **Recipients.** Each connection joins `user:{id}`, and admins also join `admins`. A change goes to
  the creator, the assignee, the **previous** assignee (the task leaves their list) and the admins.
- **Token on the hub only.** The JWT is accepted from the `access_token` query parameter only for
  `/hubs/tasks`. Every other endpoint still requires the header. Hosting request logs (which would
  include the query string) stay at `Warning`, and Serilog logs only the path. Server-sent events are
  disabled, because they would keep the token in the URL for the whole connection. The browser client
  logs nothing, because its log lines can include the URL.
- **Revocation reaches open connections.** A password change or account removal closes that user's
  connections at once. The hub checks the token again after it registers a connection, so one that is
  opening at that moment is closed too. A connection also ends when its token expires (`CloseOnAuthenticationExpiration`).
  When the web app loses its connection, it checks `GET /api/users/me`, so a revoked session signs out
  immediately.
- **Best effort.** A failed push is logged and never fails the request that saved the change. Clients
  that reconnect refetch everything, because missed signals are not replayed.

## Consequences
- The open-connection registry is in memory, so this design fits **one API instance**. Scaling out
  needs a SignalR backplane (for example Redis) and a shared registry.
- Each signal causes a few refetches per client. Signals that arrive within 250 ms are batched
  into one refetch.
- The token is in the WebSocket URL. That URL is not stored in browser history and is not logged by
  this API, but a reverse proxy in front of the API must not log query strings for `/hubs/*`.
