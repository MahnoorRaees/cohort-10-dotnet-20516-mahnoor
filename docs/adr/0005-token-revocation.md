# ADR-0005: Revoke JWTs with a per-user token version

**Status:** Accepted

## Context
JWTs are self-contained: once issued, a token is accepted until it expires
([ADR-0002](0002-jwt-authentication.md)). That is not acceptable for a few events:

- a user **changes their password** (for example because they think it leaked),
- an Admin **deletes a user**,
- a user's **role changes**.

In each case the old tokens must stop working immediately, not up to 60 minutes later.

## Decision
- `User` has an integer **`TokenVersion`** column. Every issued token carries it as the `tv` claim.
- After the signature and lifetime are validated, `JwtBearerEvents.OnTokenValidated` runs
  `TokenRevocationValidator`, which reads one row by primary key and rejects the token (401) when:
  - the user no longer exists (soft-deleted),
  - `tv` differs from the stored `TokenVersion`, or
  - the `role` claim differs from the stored role.
- Changing the password and deleting a user increment `TokenVersion`. The password-change endpoint
  returns a **new token**, so the current session continues while every other session is signed out.

## Alternatives considered
- **Token deny-list** (store revoked `jti` values): needs storage that grows with every revocation and
  a clean-up job. A version number per user does the same with one column.
- **Very short tokens + refresh tokens**: still leaves a window, and adds a second token type. It can
  be added later on top of this design.

## Consequences
- One indexed primary-key lookup per authenticated request. This is cheap, and it also guarantees
  that a deleted user can never act through an old token.
- Tokens issued before this change have no `tv` claim and are rejected, so users log in once again.
- `TokenVersion` is also an EF Core **concurrency token**. If two requests change the same account at
  the same time (for example two password changes), only the first save succeeds; the other gets `409`
  instead of silently overwriting it. This needs no schema change, only the model configuration.
- Revocation only works where this check runs. Every instance that serves requests with the same
  signing key must run a version that has it. During a rolling deployment from a version without it,
  an old instance still accepts revoked tokens until they expire, so do not rely on revocation until
  the rollout is complete. Rotating the signing key (`Jwt:Key`) does not close that gap on its own: it
  only invalidates old tokens on instances that already use the new key. It is safe once no instance
  still validates tokens with the old key.
- **Rollbacks can bring old tokens back.** Two operations undo revocations:
  - running an older build without this check (it accepts any token that is signed and not expired);
  - reverting the migration that added `TokenVersion` and applying it again, which sets every
    version back to 0, so tokens revoked from version 0 match again.

  After either one, **rotate `Jwt:Key`** once every instance runs the current build. Every token issued
  before is then rejected, revoked or not, and users sign in again. Tokens live at most 60 minutes, so
  only tokens issued in the last hour are at risk, and rotating the key removes even those.
- The check runs once per request, when the token is validated. A request that passed it just before
  the account was deleted can still finish its own write; every later request with that token gets
  `401`. Closing that window would need a lock on the user row in every write, which this app does not
  need: the deleted account can make no further request.
- The admin recovery switch (`AdminSeed:ResetPassword`) applies each configured password once. The
  admin row keeps a hash of the seed password last applied (`SeedPasswordHash`), so a restart with the
  switch still on does not undo a password the admin chose later, and does not revoke its tokens again.
