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
- `functions/` — Cloudflare Pages Functions: `GET /api/data`, `POST /api/action` (runs the same reducer as the client)
- `migrations/` — D1 schema
- `src/domain/` — calculations, alert rules and actions (no UI)
- `src/screens/` — one file per screen
- `src/i18n.ts` — all text in English and Arabic

`rush_wash_chemical_app.html` is the original single-file prototype, kept for reference.

## Backend (Cloudflare Pages Functions + D1)

The server keeps the site's data in one D1 row and applies the same actions the UI dispatches, using `src/domain/reducer.ts`. Saves carry a version number, so two people saving together are retried rather than overwritten. Without a server (plain `npm run dev`) the app still works from localStorage.

```
npx wrangler d1 create rush-wash     # paste the id into wrangler.toml
npm run db:migrate                   # local database
npm run dev:api                      # build, then serve app + API on :8788
npm run db:migrate:remote            # production database
```

In Cloudflare Pages, add a D1 binding named `DB` to the project (Settings → Bindings).

### Login and roles

With a server, everyone signs in (username + password, session cookie). Without one, the demo role switch is used.

- **Shift Lead**: readings, refills, car counts, acknowledge alerts.
- **Manager**: all of that, plus Setup (chemicals, tanks, programs, pump calibration), resolving alerts and managing users (Setup → Users).

The server enforces this (`src/domain/permissions.ts`); hiding screens in the UI is only a convenience. Refills are recorded under the signed-in person's name.

First manager: set a secret `ADMIN_PASSWORD` (Pages → Settings → Variables and Secrets; locally put `ADMIN_PASSWORD=...` in `.dev.vars`). The first sign-in as `admin` with that password creates the account; change the password afterwards in Setup → Users. The secret is ignored once any user exists. Run `npm run db:migrate:remote` again to add the user tables.

Passwords are stored as salted PBKDF2 hashes, sessions last 14 days, and an account locks for 5 minutes after 5 wrong passwords.

Not done yet: photos are still stored inside the data row (D1 rows are limited to about 1 MB, so move them to R2 before real use), there is no self-service password change or "forgot password" (a manager resets it), and "today" is still fixed at 2026-12-01.

## Limits of the mock version

- "Today" is fixed at 2026-12-01.
- Without a server, data stays in one browser. Setup → Reset Demo Data restores it.
- The Shift Lead / Manager switch is a demo control, not access control.

## Deploy on Cloudflare Pages

Connect this repository in Cloudflare (Workers & Pages) and use:

- Build command: `npm run build`
- Build output directory: `dist`
- Node version: read from `.node-version`

No environment variables or redirect rules are needed. The site is served over https, which the live camera requires.

Set `ADMIN_PASSWORD` as a secret before first use (see Login and roles).
