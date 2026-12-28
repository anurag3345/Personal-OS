# Putting Personal OS online

These steps use [Vercel](https://vercel.com) for the app and [Neon](https://neon.com) for the database. Both have a
free plan. Vercel's is for personal, non-commercial use.

## 1. App and database

1. In Vercel, choose **Add New > Project** and import this GitHub repository. Before you deploy, add one
   environment variable: `BETTER_AUTH_SECRET`, with the output of `openssl rand -hex 32`. Mark it as sensitive.
2. Deploy. This first build fails, because there is no database yet.
3. In the project, open **Storage**, create a **Neon** database in **Singapore**, on the free plan, and connect it to the
   project for Production. Neon Auth is not needed. Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` by itself.
4. Open **Deployments** and redeploy the last one. Each production build first creates or updates the tables.
5. Open the app's address **right away** and create your account. The first person to do so gets the only account:
   after that, sign-up closes.

`vercel.json` runs the app in Singapore, next to the database. If you choose another region, change both.

To let other people make accounts, set `ALLOW_SIGN_UP` to `true` and redeploy. Each account only sees its own records.
Set it to `false` to close sign-up completely. Set `APP_URL` if you use your own domain.

**Moving your data from this computer:** export it in Settings > Data here, then import that file online.

## 2. Somewhere else

Any place that runs Next.js and any Postgres will do. Set `DATABASE_URL`, `BETTER_AUTH_SECRET` and `APP_URL`, and run
`npm run db:migrate` before each new version.

While `.env` on your computer has a `DATABASE_URL`, the app there uses that database too, and needs
`BETTER_AUTH_SECRET`. To go back to the `.data` folder, remove both.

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
