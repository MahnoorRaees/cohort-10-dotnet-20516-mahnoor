## Summary
<!-- What does this PR change and why? -->

## Changes
-

## How to test
<!-- Steps, endpoints or screens a reviewer can use to verify the change. -->

## Screenshots
<!-- For UI changes. Delete if not applicable. -->

## Checklist
- [ ] `dotnet format --verify-no-changes`, `dotnet build` and `dotnet test` pass locally
- [ ] Frontend: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass
- [ ] New or changed behaviour is covered by tests
- [ ] No secrets, `bin/`, `obj/`, `logs/` or `node_modules/` committed
- [ ] Database changes are made through an EF Core migration
- [ ] New or changed migrations were applied to a fresh SQL Server database (see CONTRIBUTING.md)
- [ ] Deletes are soft deletes
- [ ] SonarQube quality gate passes for both projects (`./scripts/sonar-scan.sh`, see CONTRIBUTING.md)
- [ ] README / docs updated where needed
