# Architecture Decision Records

Short documents that capture an important decision, the context behind it and its consequences.

| # | Decision | Status |
|---|---|---|
| [0001](0001-soft-delete.md) | Soft delete through a global query filter | Accepted |
| [0002](0002-jwt-authentication.md) | Stateless JWT authentication with two roles | Accepted |
| [0003](0003-code-first-migrations.md) | EF Core code-first migrations, applied on startup | Accepted |
| [0004](0004-single-api-project.md) | Single API project organised by responsibility | Accepted |
| [0005](0005-token-revocation.md) | Revoke JWTs with a per-user token version | Accepted |
| [0006](0006-task-authorization.md) | Task visibility and permissions enforced in the service layer | Accepted |
| [0007](0007-frontend-session-and-csp.md) | Web session in sessionStorage, strict CSP on the built app | Accepted |
| [0008](0008-realtime-task-updates.md) | Live task updates: SignalR signals, data re-read through the API | Accepted |
