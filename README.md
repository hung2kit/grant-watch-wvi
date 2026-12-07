# Grant Watch

Grant Watch watches donor websites for funding opportunities. On a schedule it searches each website with Serper, uses OpenAI to decide which pages are worth reading and to extract opportunities from them, and emails a ranked report to the team. A web console lets staff manage the websites we watch, the recipients, the schedule and the settings, and review everything that has been found.

It runs as two processes that share one Postgres 16 database:

| Process | Entry point | What it does |
| --- | --- | --- |
| **web** | `next start` (Next.js App Router) | The console and its JSON API. Never calls OpenAI, Serper or SMTP. |
| **worker** | `tsx worker/index.ts` | Checks the schedule every ten minutes and executes runs. The only process holding the OpenAI, Serper and SMTP credentials. |

Scheduling and the job queue are [pg-boss](https://github.com/timgit/pg-boss), stored in the same database. There is no Redis.

## Deploy to a server (Docker)

On the server (Node is not required — only Docker):

```bash
git clone <your-repo-url> grant-watch && cd grant-watch
cp .env.example .env
# Edit .env — minimum:
#   AUTH_SECRET=$(openssl rand -base64 32)
#   APP_BASE_URL=https://your-domain.example
#   OPENAI_API_KEY=…
#   SERPER_API_KEY=…
npm run deploy          # or: bash scripts/deploy.sh
```

That builds and starts **postgres**, **worker** and **web**. Migrations run automatically with the worker.

Create the first admin (local username/password — OIDC not required):

```bash
docker compose exec worker npm run make-admin -- you@example.org --password 'YourPassword' --username admin
```

Open `{APP_BASE_URL}` and sign in with that username/password. Put a reverse proxy (nginx/Caddy) in front of port `WEB_PORT` (default 3000) for TLS.

Useful commands:

```bash
docker compose logs -f web worker
docker compose restart web worker
docker compose pull && docker compose up -d --build
```

## Quick start (local Docker)

```bash
cp .env.example .env
# Fill in AUTH_SECRET (openssl rand -base64 32) and the worker keys. OIDC is optional.
docker compose up -d --build
docker compose exec worker npm run make-admin -- you@example.org --password 'YourPassword' --username admin
```

Open <http://localhost:3000>.

To try SSO with the bundled development Keycloak (`alice` / `alice`, `bob` / `bob`):

```bash
docker compose --profile dev-idp up -d
```

and use these values in `.env`:

```dotenv
AUTH_OIDC_ISSUER=http://localhost:8080/realms/grantwatch
AUTH_OIDC_CLIENT_ID=grantwatch-web
AUTH_OIDC_CLIENT_SECRET=dev-secret-change-me
AUTH_OIDC_NAME=Keycloak
```

The development realm is for local use only. Its secret and passwords are public.

## Running locally without Docker

You need Node 22 or later and Postgres 16. Docker can provide just the database: `docker compose up -d postgres`.

```bash
npm install
cp .env.example .env        # point DATABASE_URL at your database
npm run migrate             # safe to run repeatedly
npm run dev                 # web + worker together (http://localhost:3000)
```

`npm run dev` starts both processes in one terminal (prefixed `web` / `worker`). Ctrl+C stops both.

To run them separately (so you can stop one without the other):

```bash
npm run dev:web             # console only
npm run dev:worker          # worker only (restarts on change)
# or: npm run worker        # worker without file watch
```

If port 5432 is already taken on your machine, set `POSTGRES_PORT` (for example `5433`) and use the same port in `DATABASE_URL`.

## Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | both | Postgres connection string. Docker Compose overrides it to reach the `postgres` service. |
| `POSTGRES_PORT` | compose | Host port for the bundled Postgres (default 5432). |
| `APP_BASE_URL` | both | Public URL of the console. Used for the sign-in callback and for links in the email. Use `https://` in production so cookies are marked secure. |
| `AUTH_SECRET` | web | Encrypts the session cookie. Generate with `openssl rand -base64 32`. Changing it signs everyone out. |
| `AUTH_OIDC_ISSUER` | web | Issuer URL of your identity provider (see below). |
| `AUTH_OIDC_CLIENT_ID` / `AUTH_OIDC_CLIENT_SECRET` | web | The client registered for Grant Watch. |
| `AUTH_OIDC_SCOPES` | web | Defaults to `openid profile email`. The email claim is required. |
| `AUTH_OIDC_NAME` | web | Label on the sign-in button, for example "OneLogin". |
| `OPENAI_API_KEY` | worker | OpenAI API key. Needs access to the models chosen in Settings and to the web search tool. |
| `SERPER_API_KEY` | worker | [Serper](https://serper.dev) key for Google search. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | worker | Outgoing mail. Port 465 uses TLS from the start; other ports use STARTTLS when the server offers it. |

The web container is started with the worker-only secrets blanked out, so they cannot leak into the console even if `.env` is shared.

## Registering the OIDC client

Grant Watch uses the standard authorization-code flow with PKCE. Register a confidential web client with:

- **Redirect (callback) URL:** `{APP_BASE_URL}/api/auth/callback/oidc`
- **Post-logout redirect URL:** `{APP_BASE_URL}/login?signedOut=1`
- **Scopes:** `openid profile email`
- **Grant type:** authorization code

**Keycloak:** create an OpenID Connect client with *Client authentication* on and *Standard flow* enabled, add the two URLs above, and copy the secret from the *Credentials* tab. The issuer is `https://{keycloak-host}/realms/{realm}`.

**OneLogin:** add an *OpenId Connect (OIDC)* app, set the redirect and post-logout URLs on the *Configuration* tab, set *Token endpoint authentication* to *POST* or *Basic*, and copy the client ID and secret from the *SSO* tab. The issuer is `https://{subdomain}.onelogin.com/oidc/2`.

## Users and roles

OIDC users get the **editor** role on first sign-in. Local users are created by an admin (Users page) or by the CLI below. Roles:

| Role | Can |
| --- | --- |
| viewer | See everything except admin pages. |
| editor | Also manage websites, recipients, the schedule and settings; mark, dismiss and resend opportunities; click Run now. |
| admin | Also Users, Email SMTP, Email template, Clear scan cache, and the audit log. |

**Make an email an admin** (CLI — works on the host or inside Docker):

```bash
# Promote an existing account
npm run make-admin -- someone@example.org
docker compose exec worker npm run make-admin -- someone@example.org

# Create a local admin if the email does not exist yet
npm run make-admin -- someone@example.org --password 'YourPassword' --username admin
```

Admins can also change roles on the **Users** page. Role changes apply on the next page load.

## Migrations

Migrations are plain SQL files in `db/migrations`, applied in name order by `npm run migrate`. Each file runs in its own transaction and is recorded in `schema_migrations`. An advisory lock means several processes can start at once safely. To change the schema, add a new numbered file; never edit one that has already been applied.

## How a run works

1. **Discover.** Search each active website with `{query} site:{domain}`. Drop homepages, file downloads and non-content pages such as contact or careers pages.
2. **Triage.** In one AI call, decide which new, changed or due pages are worth reading. Rejections are kept with the reason and shown on the run's detail page.
3. **Select.** Pick up to *pages per run*: new pages first, then changed ones, then those due a recheck.
4. **Extract.** Read each page with the AI. Three checks run on the result: an item with no evidence (no deadline, launch date or amount) is dropped, a past deadline marks the item expired, and a fit reason that contradicts the score caps the score.
5. **Persist.** Save each opportunity by its link. Someone is only notified again about an opportunity they have seen if its deadline changes.
6. **Report.** Rank the results in code, ask the AI for the summary text only, render the email and send it. Opportunities are marked as reported only after the email is accepted. If sending fails, the run fails and the same opportunities are included next time.

Scheduled runs happen every *N* days at the chosen local time, counted from the last scheduled run; manual runs do not move the schedule. Times that fall in a daylight-saving gap move forward to the first valid minute. If the worker was down when a run was due, one run starts at the next check, not one for every missed slot. Only one run executes at a time. A run that stops reporting progress for three minutes, or exceeds its time limit, is marked failed with the reason.

## Tests

```bash
npm test            # unit tests for the pure domain logic (schedule, guards, deadlines, ranking…)
npm run test:int    # integration tests against a real database
npm run typecheck
```

The integration tests create and migrate a separate database named after yours with a `_test` suffix (for example `grantwatch_test`), so they never touch real data. They use stand-in search, AI and mail services, so no API keys are needed.

## Project layout

```
app/              Next.js pages and API routes (app/api/**)
components/       UI components (shadcn-style primitives in components/ui)
lib/domain/       Pure logic: scheduling, URL filtering, guards, ranking. No network or database access.
lib/db/           SQL queries and the migration runner
lib/services/     Serper, OpenAI, page fetching and SMTP adapters (worker only)
lib/email/        The report email template
worker/           The worker process: schedule tick, run execution, pipeline
db/migrations/    Plain SQL migrations
dev/keycloak/     Development identity provider realm
```

## Operations

- **Logs.** Both processes log to stdout. Use `docker compose logs -f worker` to follow a run.
- **A run failed.** The run's detail page in the console shows the reason, for example a rejected API key or an unreachable mail server. The dashboard also warns after a failure.
- **Costs.** Each run records an estimated OpenAI cost. It is an estimate from published prices and may differ from your invoice.
- **Backups.** Everything, including the queue, is in Postgres. Back it up as you would any other database.
