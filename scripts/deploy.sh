#!/usr/bin/env bash
# One-shot production-ish deploy with Docker Compose.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example."
  echo "Edit it: set AUTH_SECRET, APP_BASE_URL, OPENAI_API_KEY, SERPER_API_KEY (and SMTP if needed)."
  echo "Generate AUTH_SECRET with:  openssl rand -base64 32"
  echo "Then run this script again."
  exit 1
fi

# shellcheck disable=SC1091
set -a
# Load .env for checks (compose also reads it).
source .env
set +a

missing=()
[[ -z "${AUTH_SECRET:-}" ]] && missing+=(AUTH_SECRET)
[[ -z "${APP_BASE_URL:-}" ]] && missing+=(APP_BASE_URL)
[[ -z "${OPENAI_API_KEY:-}" ]] && missing+=(OPENAI_API_KEY)
[[ -z "${SERPER_API_KEY:-}" ]] && missing+=(SERPER_API_KEY)
if ((${#missing[@]})); then
  echo "Fill these in .env before deploying: ${missing[*]}"
  exit 1
fi

echo "Building and starting postgres + worker + web…"
docker compose up -d --build

echo
echo "Deployed."
echo "  Console: ${APP_BASE_URL}"
echo "  Logs:    docker compose logs -f web worker"
echo
echo "Create or promote an admin (local login):"
echo "  docker compose exec worker npm run make-admin -- you@example.org --password 'YourPassword' --username admin"
echo
echo "Or promote an existing email after first sign-in:"
echo "  docker compose exec worker npm run make-admin -- you@example.org"
