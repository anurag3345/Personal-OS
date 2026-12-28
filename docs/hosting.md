# Putting Personal OS online

You need a [Neon](https://neon.com) database and one place to run a Next.js project. These steps use
[Vercel](https://vercel.com), whose free plan is for personal, non-commercial use.

This has been tested against a normal Postgres database, but not yet on Neon and Vercel themselves.

## 1. Database

1. Create a Neon project. Its own Auth and Data API are not needed.
2. Copy `.env.example` to `.env`. Fill in `DATABASE_URL` from **Connect** in the Neon console.
3. Run `npm run db:migrate`, then `npm run owner:create` to make your account.

While `.env` has a `DATABASE_URL`, the app on your computer uses that database too, and needs
`BETTER_AUTH_SECRET`. To go back to the `.data` folder, remove both.

## 2. App

1. Put this project in a **private** GitHub repository and import it in Vercel.
2. Add these environment variables:
   - `DATABASE_URL`: the pooled connection from Neon
   - `BETTER_AUTH_SECRET`: the output of `openssl rand -hex 32`
   - `APP_URL`: the address Vercel gives you, with no slash at the end
3. Deploy, open the address and sign in.

Nobody can sign up online unless you also set `ALLOW_SIGN_UP` to `true`. Then anyone with the address can make
an account. Each account only sees its own records.

After an update that adds a file to `database/migrations`, run `npm run db:migrate` before you deploy.

**Moving your data from this computer:** export it in Settings > Data here, then import that file online.

## 3. Backups

Do this before you enter anything you would miss.

1. In Cloudflare, create a private R2 bucket named `personal-os-backups`, and an API token with
   **Object Read & Write** for only that bucket.
2. Fill in the R2 lines and `BACKUP_PASSPHRASE` in `.env`. Without the passphrase, backups cannot be opened.
3. Install the PostgreSQL tools, the same version as Neon or newer: `brew install libpq && brew link --force libpq`.
4. Run `npm run backup`, then `npm run restore -- --list`.

For a backup every night, add `DATABASE_URL` and the values above as secrets in the GitHub repository, under
**Settings > Secrets and variables > Actions**. Then run **Actions > Backup** once to test it.
When it works, add a repository **variable** named `BACKUPS` with the value `on` on the same page. Until then the nightly run is skipped.

**Restoring:** `npm run restore -- --to "<connection string of an empty database>"`. Add `--replace` to
overwrite a database that is in use. Practise this once. After rewinding the database in the Neon
console, run `npm run db:new-epoch`.
