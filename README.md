# Rush Wash — Chemical & Tank Operations

React + TypeScript app (EN/AR, light/dark) for the whole site team: chemical and tank operations, plus to-dos, checklists, inspections, issues and supplies. The chemical part runs on demo data until a server is connected; the team modules need the server.

```
npm install
npm run dev     # local dev server
npm test        # calculation and action tests
npm run build   # type check and production build into dist/
```

## Layout

- `src/data/mock.ts` — generated demo data for one site
- `src/data/repository.ts` — talks to the API; falls back to localStorage when no server answers
- `functions/` — API handlers: `GET /api/data`, `POST /api/action` (runs the same reducer as the client), and `/api/ops/*` for the team modules
- `worker/index.ts` — Worker entry that routes `/api/*` to those handlers
- `migrations/` — D1 schema
- `src/domain/` — calculations, alert rules and actions (no UI)
- `src/screens/` — one file per screen
- `src/i18n.ts` — all text in English and Arabic

## Levels and usage

- **Usage comes from refills.** A cycle's usage is the litres added at the refill that ends it, so each score is most accurate when refills bring the tank back to about the same level. Cycles closed before this rule keep their reading-based figure.
- **Opening and closing readings are estimates.** They set the level shown, the days left, the reorder date and the low-stock and possible-loss alerts, never usage.
- Readings can be entered in litres or in cm measured from the floor (25 L jerrycan calibration: `cmToLitres` in `src/domain/calc.ts`).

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

### Team operations

Unlike the chemical data (one JSON row), these use their own D1 tables and small REST endpoints under `/api/ops/*`, so history can grow. They need the server (a notice shows without one). "Today" for these is the date in Asia/Riyadh, computed on the server.

| Module | What it does | Manager only |
| --- | --- | --- |
| To-Do (`tasks`) | Tasks with priority, due date, assignee, comments and photos | Assign to others, delete; edit tasks made by others |
| Checklists | Each active template gets a copy per day (created on first open); items can require a photo; unfinished past days show as missed | Edit templates (Setup → Checklists) |
| Inspections | Started when needed from an inspection type; each item is rated pass, fail or N/A with note and photos; score is passes out of passes and fails; submitted ones are locked; a failed item can be reported as an issue. Crew can only view | Edit inspection types (Setup → Inspections), change others' drafts, delete submitted ones. Team Leaders and up carry them out |
| Issues | Anyone reports a problem with photos; anyone takes it on; can spawn a task | Resolve, reopen, assign to others, delete |
| Supplies | Stock with every change logged, minimum levels, order requests (requested → ordered → received adds stock once) | Catalog edits, mark ordered/received |

Photos on these records are uploaded to R2 through `/api/photo` and linked in the `attachments` table (camera or gallery; pictures are shrunk to 1600 px first). Deleting a record deletes its files. Rules live in `src/domain/permissions.ts` (`canOps`) and are enforced by the endpoints. Apply the new tables with `npm run db:migrate` locally and `npm run db:migrate:remote` before deploying.

Not done yet: no notifications (everything is in-app), single site only, there is no self-service password change or "forgot password" (a manager resets it), and the chemical module's "today" is still fixed at 2026-12-01.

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
