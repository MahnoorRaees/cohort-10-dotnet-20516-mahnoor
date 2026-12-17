#!/usr/bin/env bash
# Runs SonarQube analysis for the API and the web app, with test coverage.
#
#   SONAR_TOKEN=<analysis token> ./scripts/sonar-scan.sh [backend|frontend|all]
#
# SONAR_HOST_URL defaults to the local server from docker-compose.sonar.yml.
# The token is read from the environment, never from a file in the repo.
# (The .NET scanner only accepts it as an argument, so on a shared machine
# other users could see it in the process list while the backend scan runs.)
set -euo pipefail

target="${1:-all}"
case "$target" in
  backend | frontend | all) ;;
  *)
    echo "usage: $0 [backend|frontend|all]" >&2
    exit 2
    ;;
esac

if [[ -z "${SONAR_TOKEN:-}" ]]; then
  echo "Set SONAR_TOKEN to a SonarQube analysis token first (see CONTRIBUTING.md)." >&2
  exit 1
fi
export SONAR_TOKEN
export SONAR_HOST_URL="${SONAR_HOST_URL:-http://localhost:9000}"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

scan_backend() {
  cd "$root/backend"
  rm -rf TestResults/sonar
  dotnet tool restore
  dotnet sonarscanner begin \
    /k:taskora-backend /n:"Taskora backend" \
    /d:sonar.host.url="$SONAR_HOST_URL" /d:sonar.token="$SONAR_TOKEN" \
    /d:sonar.cs.opencover.reportsPaths="TestResults/sonar/**/coverage.opencover.xml" \
    /d:sonar.exclusions="**/Migrations/**" \
    /d:sonar.coverage.exclusions="**/Migrations/**,**/Program.cs"
  dotnet build --no-incremental
  dotnet test --no-build --settings coverage.runsettings \
    --collect:"XPlat Code Coverage" --results-directory TestResults/sonar
  dotnet sonarscanner end /d:sonar.token="$SONAR_TOKEN"
}

scan_frontend() {
  cd "$root/frontend"
  npm run test:coverage
  # Settings come from frontend/sonar-project.properties.
  npx --yes @sonar/scan@5.1.0
}

[[ "$target" != frontend ]] && scan_backend
[[ "$target" != backend ]] && scan_frontend
echo "Done. Results: $SONAR_HOST_URL/dashboard?id=taskora-backend and ?id=taskora-frontend"
