# Aqderi
Attendance management for Nigerian tertiary institutions. Powered by Kryptonia Tech Ltd.

Institutions set up their structure, courses and people. Lecturers open attendance for a class, and students mark themselves with a QR code or PIN.

## Stopping impersonation
A password can be given away, so the person in the room has to be checked.
- **Own phone.** A student's first approved mark registers their phone. Marking from it, inside the class, needs nothing more. A phone belongs to one student.
- **Any other phone** (borrowed, new, a private tab) is held. The lecturer checks the student's ID card, then confirms. "Confirm, own phone" registers the new phone.
- **Spot checks.** Ending a class first closes marking and picks approved students at random (one in twenty, between 3 and 10) for an ID check.

Not covered: a friend who marks for someone who has never registered a phone, unless a spot check picks them, and a student who sends their actual phone to class. Lecturer decisions are recorded under their name.

## The location check
A shared code should not work from the hostel. When a lecturer opens attendance, their phone's position is taken as the class. A student who marks from more than about 100 m away (plus both phones' margin of error, up to 250 m more), or who shares no usable position, is **held for the lecturer** to confirm or mark absent. A student whose location matches is approved without a tap, and the lecturer can still mark them absent while the class is open. Held students don't count until decided, and the class can't be ended while any are waiting.

Student positions are checked once and never stored. The class position is deleted when the class ends. Phone positions can be faked and are rough indoors, so this deters proxies but cannot prove presence. A head count is still worthwhile.

## Run it on your machine
You need Node 22 and PostgreSQL 16 (Ubuntu: `sudo apt install postgresql-16`).

```sh
npm ci
npm run local
```

Open http://localhost:8787 and sign in:

| Field | Value |
|---|---|
| Institution short name | `demo` |
| Email | `admin@demo.test` |
| Password | `local demo password` |

The platform admin (approves new institutions) is `platform@demo.test`, same password, at `/#platform`.

- Data is kept between runs. `npm run local -- --reset` starts fresh.
- Settings are in `.dev.vars`, created from `.dev.vars.example` on the first run.
- Use test data only. The local database has no password, and the demo password is public.
- Running on a remote server? Forward the port with `ssh -L 8787:localhost:8787 user@server`, then open the address on your own device.
- There is no live reload. Restart to see changes. (`npm run dev` shows the screens with live reload, without the API.)

## Signing in
Staff and students don't need to remember the institution's short name. The admin's home screen shows a sign-in link, and each activation code comes with a link that fills everything in. A device also remembers the last institution used.

## Check your changes
```sh
npm run check   # types, lint, unit, database and browser tests, build
```
Run `npm run test:db`, `npm run test:e2e` and `npm run check` as a normal user, not root. The browser test needs `npx playwright install chromium` once. GitHub runs the same checks on every push.

## Where things are
| Path | Contents |
|---|---|
| `app/` | Screens (Next.js, exported as static files): `screens/`, shared parts in `ui/` and `lib/` |
| `src/server/` | API and business rules. `input.ts` holds the input checks |
| `src/worker.ts` | Cloudflare Worker entry point |
| `db/` | Database migrations. See `db/README.md` |
| `tests/`, `scripts/` | Tests and local tooling |
| `docs/ARCHITECTURE.md` | Design and roadmap |

API routes are listed at the end of `src/server/api.ts`.

## Deploy
Merging to `main` deploys the app from GitHub once the checks pass, if the repository has a `CLOUDFLARE_API_TOKEN` secret. That does not change the database, so apply new migrations first.

For a first set-up, or to do it all by hand:

`sh deploy.sh` sets up the Supabase database and Cloudflare, then builds and deploys. It asks for the Supabase connection string, database password and a Cloudflare API token.

- It commits the deployment settings and pushes to `main`.
- It applies new database migrations, and asks you to confirm a backup first if the database already has tables.
- MFA is on (`REQUIRE_MFA` in `wrangler.jsonc`). Staff set up an authenticator app at their next sign-in; students use a password. The platform admin uses the key shown at the first deploy.
- Local runs leave MFA off (`.dev.vars`). To try it on, run `REQUIRE_MFA=true npm run local`.
