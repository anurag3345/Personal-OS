# Personal OS

A private app for everyday life. One Next.js project holds the screens, the server and the database setup.

## Start it on your Mac

Double-click **Start Personal OS.command**. The first start takes a minute or two, then your browser
opens http://localhost:5200 and asks you to create your account.

It needs [Node.js 22.13 or newer](https://nodejs.org). To stop it, close its window.

While the app is still being built, open `scripts/dev.command` instead. Changes then show up without a restart.

Or in a terminal: `npm install`, then `npm run dev` while changing code, or `npm run build` and `npm start`.

## Accounts

The first start asks you to create an account. For another person, sign out and choose **Create an account**.
Each account only sees its own records.

## Your data

Everything is saved in the `.data` folder of this project, and only this computer can reach it.

- **Back it up:** stop the app and copy the `.data` folder, or use Settings > Data > Export.
- **Start over:** stop the app and delete `.data`. This erases everything saved there.
- **Password:** it cannot be reset, so keep it in a password manager.

To use the app on your phone and other computers, put it online: [docs/hosting.md](docs/hosting.md).

## A test copy

`npm run demo` starts a second copy at http://localhost:5210 with sample data. Sign in with
`test@example.com` and `personal-os-test`. It keeps its data in `.data-demo` and never opens `.data`,
so nothing you do there touches your own records. It starts fresh each time.

## What each section is for

| Section | Use it to |
|---|---|
| Overview | See everything at a glance. Arrange its cards in Settings > Overview |
| Inbox | Drop a thought quickly, then turn it into a task or a note |
| Calendar | Plan events, and see when tasks, goals and projects are due |
| Tasks | Move work from To Do to Done, on a board or in a list |
| Focus | Work on one thing with a timer and breaks, and see where your time goes |
| Mind Space | Write notes and link them. The graph shows how they connect |
| My Day | Plan today: the tasks you pick, your events and habits. Look back in the evening |
| Projects | Keep the tasks, milestones, notes and costs of one thing together, sorted by built-in categories or your own |
| Settings > Appearance | Choose light or dark, a colour theme and a logo |
| Journal | Write how a day went, with a mood and tags. The life timeline gathers the moments to remember |
| Goals | Follow long-term aims with check-ins, progress and streaks |
| Habits | Tick off what you want to do again and again, and see streaks and missed days |
| Finance | Record accounts, income and expenses, and see where money goes |
| Reports | See how tasks, habits, projects and money went over any period |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app and shows code changes at once |
| `npm run build`, `npm start` | Builds the app, then runs it |
| `npm run demo` | Runs the test copy |
| `npm run typecheck`, `npm run lint`, `npm test` | Checks the code |
| `npm run e2e` | Browser tests. Run `npm run build` first |
| `npm run db:migrate`, `npm run owner:create` | Set up an online database |
| `npm run backup`, `npm run restore -- --list` | Encrypted backups in Cloudflare R2 |

How it is built: [docs/architecture.md](docs/architecture.md).
