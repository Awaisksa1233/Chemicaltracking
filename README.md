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
- `src/data/repository.ts` — load/save (localStorage today; swap for an API here)
- `src/domain/` — calculations, alert rules and actions (no UI)
- `src/screens/` — one file per screen
- `src/i18n.ts` — all text in English and Arabic

`rush_wash_chemical_app.html` is the original single-file prototype, kept for reference.

## Limits of the mock version

- "Today" is fixed at 2026-12-01.
- Data stays in one browser. Setup → Reset Demo Data restores it.
- The Shift Lead / Manager switch is a demo control, not access control.

## Deploy on Cloudflare Pages

Connect this repository in Cloudflare (Workers & Pages) and use:

- Build command: `npm run build`
- Build output directory: `dist`
- Node version: read from `.node-version`

No environment variables or redirect rules are needed. The site is served over https, which the live camera requires.

There is no login: anyone with the address can open the app.
