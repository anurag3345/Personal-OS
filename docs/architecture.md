# Architecture

```
app/          Next.js: the page, and the API routes under app/api
server/       Database connection, sign-in, and the rules every API route follows
src/          The app itself: screens, components, and
  src/shared    record schemas (Zod), defaults, date and money helpers
  src/data      storage in the browser, sync, export and import
database/     SQL migrations, and the migrate, backup and restore scripts
test/, e2e/   Unit, database and browser tests
```

## How data moves

```
screen → save() → IndexedDB (record + outbox entry) → sync engine → /api/sync → sync_push / sync_pull
   ↑________________ live query ___________________________|
```

Screens only read from and write to the device. They never wait for the network, and they never
call the database directly.

**Rules**

1. A device sends its waiting changes, then asks for news.
2. Ids are made on the device and every change has its own id, so resending never duplicates.
3. Deleting sets `deleted_at`. Clients have no permission to delete rows; see Deleting forever.
4. A change carries only the fields that changed and the values the device saw before. Edits to
   different fields both apply. For the same field, the newest edit is kept and the other goes to
   `record_history`, shown in Settings > Sync.
5. A change the server refuses stays on the device until the owner retries or discards it.
6. After a restore the database has a new `sync_epoch`. Each device then compares everything and
   sends back what is newer or missing.

A deleted record stays deleted when another device edits it. The edit is kept and visible if the
record is restored from Trash.

**Deleting forever.** Notes, captures and journal entries in Trash can be removed for good. The device saves a record in `purges`;
the server then deletes the row and its history, and every other device removes its copy when it syncs. Later
edits, restores and imports cannot bring the record back.

**Money is different.** Tables marked `ask_on_conflict` never settle by themselves. The server keeps
the value it has, and the other one waits in `record_history` until the owner chooses. The app shows
a notice until then.

**When it syncs:** at start, on reconnect, when the app comes back into view, just after an edit, and
every 15 minutes while visible. More polling would keep Neon's free compute awake; it sleeps after
5 idle minutes.

## Adding a synced table

1. New migration in `database/migrations`. Copy the system columns from `captures`, then
   call `app_private.register_synced_table('name', array['field', …])`. It adds row level security,
   grants, the revision trigger and the index.
   For money, also set `ask_on_conflict` for it, as `0002_money.sql` does.
2. Add its schema to `entitySchemas` in `src/shared/entities.ts`.
3. Add a Dexie table and a new `version()` in `src/data/db.ts`.

Never edit an applied migration; the runner refuses. Money columns are `numeric`, and travel as
strings so JavaScript never rounds them.

## Security

- Row level security scopes every table to `auth.user_id()`. A test fails if a table in `public`
  lacks it, or is open to visitors or deletion.
- The sync functions run as the signed-in user, not as an administrator.
- Every request about data checks the session cookie, then switches to the `authenticated` role with
  your user id. That role cannot reach the `login` schema, where accounts and sessions are.
- The session cookie cannot be read by scripts. Requests that change something must come from the
  app's own address.
- On this computer anyone can make an account, through `localhost` only. Online, only the first person can,
  unless `ALLOW_SIGN_UP` is `true`. Each account has its own rows on the server and its own database in the browser.
- Signing in to another account loads the app again, so nothing the last one had open stays in memory.
- `proxy.ts` limits each page to its own scripts and its own server.
- Data on a device is not encrypted by the app. It relies on the device's lock and disk encryption.

## One project, two databases

Without `DATABASE_URL`, the server runs Postgres inside its own process (PGlite) and keeps it in
`.data`. With it, the server uses Neon. Both use the same migrations and access rules. Only one process
may open `.data` at a time.

## Screens and addresses

Next.js serves one page for every address, and `src/app.tsx` picks the screen in the browser. Next.js's own
routing asks the server on every change of screen, which would break working offline. `public/sw.js` keeps
that one page and its files on the device.

## Look

`app/globals.css` holds the built-in colour theme, light and dark, and `app/themes.css` holds the other five with the same tokens in another hue. `src/look.ts` puts the chosen theme on the page. The `tone-*` utilities make the soft panels (peach, butter, sky, mint) and recolour what is inside them. The logos are shapes in `src/lib/logos.ts` that take their colours from the theme, and the browser tab gets the same picture. The installed app keeps the fixed icons in `public`. Dark is the default.

## Choices that differ from the blueprint

| Blueprint | Here | Why |
|---|---|---|
| Supabase | Neon | Anurag's decision, 28 December 2026 |
| Realtime | Sync on focus, after edits, and every 15 minutes | Neon Realtime is in beta and [rejects tables with row level security](https://neon.com/docs/realtime/overview.md) |
| React with Vite | Next.js | One project for screens and server. Anurag's decision, 28 December 2026 |
| Cloudflare Pages | Any host for Next.js, such as Vercel | Follows from Next.js |
| TanStack Query for all data | Live queries on the device, TanStack Query for online-only lists | The device is the first source, so there is no server cache to manage |
| date-fns, date-fns-tz | The browser's own `Intl` | Covers time zones without a library |
| Finance in Phase 5 | Accounts, income, expenses and statistics now | Anurag's chosen design is built around them |
| Many packages | One | Easier to run and host |

## The macOS and Android apps

The blueprint packages the web files inside Tauri and Capacitor. Next.js needs its server, so those apps
will instead be windows that open the online address. That means hosting comes first. Offline use
then depends on the service worker inside those windows, which is untested.

## Tests

- `npm test`: units, the real SQL, and the server with a new database. Needs nothing else. With
  `TEST_DATABASE_URL`, `test/server.test.ts` runs against a real Postgres instead.
- `npm run e2e`: the built app in Chromium. Needs `npx playwright install chromium`, or `CHROME_BIN`.
