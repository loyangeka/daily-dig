# ⛏️ Daily Dig

**A fresh treasure map every day. 8 digs. One chest. Everyone digs the same map.**

Daily Dig is a bite-sized daily game that lives inside a Reddit post, built on
Devvit Web for Reddit's **Game of the Day Hackathon**.

- **App listing:** https://developers.reddit.com/apps/dailydig-hunt
- **Play it:** the demo post in r/dailydig_hunt_dev (public test subreddit)

## How to play

- A new 6×6 map drops every day at **00:00 UTC** — the same map for every
  player, generated deterministically from the date.
- You get **8 digs**. Tap a tile to dig it up.
- Buried in the map: **1 chest (500 pts)**, 4 gems (50 pts), 7 gold nuggets
  (30 pts) — and 5 traps (−40 pts, score never drops below 0).
- Every dug tile shows a number: **how many steps it is from the chest**.
  Use the numbers to triangulate before you spend your next dig.
- Find the chest and the round ends instantly — every unused dig converts
  to a **+20 pt bonus** (a perfect first-dig chest scores 640).
- When your round ends you get one clean result card: final score, your
  rank on today's leaderboard, and your day streak — plus three things to do:
  - 🌡️ **Community heatmap** — see where *everyone* dug today, aggregated.
  - 🗺️ **Reveal the map** — where the chest was hiding all along.
  - 📋 **Copy my result** — an emoji-grid of your digs, ready to paste into
    the comments.
- Come back tomorrow: a fresh map, and your **streak** keeps burning. 🔥

## Why judges might like it

**Concept — a daily ritual, not a one-off toy.**
One deterministic map per day (a pure function of the UTC date) means every
player faces the exact same ground. Scores are comparable, the leaderboard
is fair by construction, and "did you find today's chest?" becomes a daily
conversation.

**UX / Polish — instant, legible, one-thumb.**
Zero instructions wall: one line of context, a shovel-pip dig counter, and
hints that teach the game as you play (hot/warm/cold distance badges on every
dig). Animations are quick pops and shakes, feedback is immediate, and the
round resolves into a single end card — score, rank, streak — never a maze
of screens.

**Reddit-y — built for the comments.**
The end card's *Copy my result* button produces an emoji-grid of your round
made to be pasted into the post's comments, so players compare digs where
the community already talks. The community heatmap turns everyone's digs
into one shared picture of the day, and the daily leaderboard + streaks give
the subreddit a reason to return together tomorrow.

**Tech — small, honest architecture.**
Devvit Web with a Vite build; a Hono server on `@devvit/web/server`; all
game rules behind a tiny `Store` interface so the identical logic runs on
Devvit Redis in production and on an in-memory store in tests. The server
owns the truth: clients never receive the map during play (it is revealed
only after your round ends), every dig is validated and scored server-side.
**13/13 unit tests pass** (map determinism, scoring, streaks, leaderboard,
heatmap) and the full TypeScript typecheck is clean.

## Project layout

```
devvit.json            Devvit Web app config (entrypoints, server, menu)
vite.config.ts         Vite + @devvit/start build
src/client/            Splash cover + game UI (vanilla JS + CSS)
src/server/index.ts    Hono server: /api/state, /api/dig, post-create menu
src/server/game.ts     Game session service (rules, scoring, streaks)
src/shared/core.ts     Deterministic daily map generation + hints
tools/                 Local harness, unit tests, screenshot rig
```

## Local development (no Reddit account needed)

```bash
npm install
npm test          # 13 unit tests: map generator + game rules
npm run dev:local # playable local server with bot diggers on :8932
npm run typecheck # full typecheck incl. the Devvit server entry
npm run build     # Vite build → dist/client + dist/server
```

## On Reddit

1. `npx devvit upload` (uploads the app; do not publish during the hackathon)
2. Install it on your test subreddit, then use the subreddit menu
   **"Create Daily Dig post"** to start today's game post.
3. `npx devvit playtest <subreddit>` for live iteration.
