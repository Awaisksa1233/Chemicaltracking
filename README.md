# Rush Wash — Chemical & Tank Operations

React + TypeScript app (EN/AR, light/dark) running on mock data.

```
npm install
npm run dev     # local dev server
npm test        # calculation and action tests
npm run build   # type check and production build into dist/
```

## Layout

- `src/data/mock.ts` — generated demo data for one site
- `src/data/repository.ts` — talks to the API; falls back to localStorage when no server answers
- `functions/` — API handlers: `GET /api/data`, `POST /api/action` (runs the same reducer as the client)
- `worker/index.ts` — Worker entry that routes `/api/*` to those handlers
- `migrations/` — D1 schema
- `src/domain/` — calculations, alert rules and actions (no UI)
- `src/screens/` — one file per screen
- `src/i18n.ts` — all text in English and Arabic

## Backend (Cloudflare Worker + D1)

The server keeps the site's data in one D1 row and applies the same actions the UI dispatches, using `src/domain/reducer.ts`. Saves carry a version number, so two people saving together are retried rather than overwritten. Without a server (plain `npm run dev`) the app still works from localStorage.

```
npm run db:migrate         # local database
npm run dev:api            # build, then serve app + API on :8787
npm run db:migrate:remote  # production database (already applied once)
```

Photos from the camera are stored in the R2 bucket `rush-wash-photos` (binding `PHOTOS`) and only their path is kept in the site data. Create the bucket once with `npx wrangler r2 bucket create rush-wash-photos`. Any signed-in user can upload and read photos; files are served with `nosniff` and a sandbox policy. Without a server, photos stay in the browser as before.

`wrangler.toml` serves `dist/` as static assets and runs the Worker only for `/api/*`. The D1 database is `rush-wash`. In the Cloudflare build settings leave the build command empty and use deploy command `npx wrangler deploy` (it builds first).

### Login and roles

With a server, everyone signs in (username + password, session cookie). Without one, the demo role switch is used.

- **Shift Lead**: readings, refills, car counts, acknowledge alerts.
- **Manager**: all of that, plus Setup (chemicals, tanks, programs), resolving alerts and managing users (Setup → Users).

The server enforces this (`src/domain/permissions.ts`); hiding screens in the UI is only a convenience. Refills are recorded under the signed-in person's name.

First manager: set a secret `ADMIN_PASSWORD` (Worker → Settings → Variables and Secrets; locally put `ADMIN_PASSWORD=...` in `.dev.vars`). The first sign-in as `admin` with that password creates the account; change the password afterwards in Setup → Users. The secret is ignored once any user exists. Run `npm run db:migrate:remote` again to add the user tables.

Passwords are stored as salted PBKDF2 hashes, sessions last 14 days, and an account locks for 5 minutes after 5 wrong passwords.

Not done yet: photos are still stored inside the data row (D1 rows are limited to about 1 MB, so move them to R2 before real use), there is no self-service password change or "forgot password" (a manager resets it), and "today" is still fixed at 2026-12-01.

## Limits of the mock version

- "Today" is fixed at 2026-12-01.
- Without a server, data stays in one browser. Setup → Reset Demo Data restores it.
- The Shift Lead / Manager switch is a demo control, not access control.

## Deploy on Cloudflare

Connect this repository under Workers & Pages (Worker named `chemicaltracking`):

- Build command: leave empty (`wrangler deploy` runs `npm run build` itself)
- Deploy command: `npx wrangler deploy`
- Node version: read from `.node-version`
- Secret `ADMIN_PASSWORD` (Settings → Variables and Secrets), see Login and roles above.

The site is served over https, which the live camera requires.
