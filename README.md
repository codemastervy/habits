# Habits

A habit tracker with goals that fit real life.

**[Open the app](https://codemastervy.github.io/habits/)**. It\'s the full app, not a demo: nothing to sign up for, and everything you enter is saved in your browser on your device.

<p>
  <img src="docs/screenshots/laptop.png" alt="habits on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another habits screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="habits on a phone" width="280"></p>

- **Flexible goals:** every day, on certain days (weekdays, Mon/Wed/Fri…), or a number of times a week. Days off the schedule are rest days and don't break a streak, and today never breaks one until it's over.
- **Amounts:** yes/no habits, or count up to a daily target ("8 glasses of water", "20 pages").
- **Today:** one tap to tick off, what's left today, and this week at the top. Tap an earlier day to fill in something you forgot to log.
- **Streaks and stats:** current and best streak (in days or weeks), the share of days (or weeks) done over the last 30 days, and a heatmap per habit.
- **Your year:** a year heatmap of how much of each day's habits got done.
- Notes per day, archive habits you've finished with, reorder, six colours. Works on phones and laptops, light and dark mode. Everything is stored in your browser; back up and restore as a file.

## Sync across devices (optional, not switched on)

A Cloudflare Worker with passkey sign-in and a D1 database is ready in `worker/`, and the app side is in `src/cloud/`. It stays off until you deploy the Worker and set one repo variable. See [docs/CLOUD.md](docs/CLOUD.md).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```
