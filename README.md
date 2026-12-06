# Padel Americano

A mobile web app for running social padel Americano sessions: set up an event, generate rounds,
enter scores courtside and show a live leaderboard. Everything is stored on the device (IndexedDB);
there is no server and no account. Works offline after the first visit.

## Using it on an iPhone

1. Open the site in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open it from the home screen from then on. This also stops iOS clearing saved events from
   websites you haven't visited for a while.

Data lives only in that browser on that phone. Clearing Safari's website data or changing phone loses it.

## Development

```sh
npm install
npm run dev      # local dev server
npm test         # unit tests (Vitest)
npm run build    # type-check and production build into dist/
```

Pushing to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## How it works

- `src/domain/` – pure logic, no UI or storage: scheduling, leaderboard, scoring, share text. Fully unit tested.
- `src/db/` – Dexie (IndexedDB) tables and the actions the screens call.
- `src/pages/`, `src/ui/` – React screens and components.

### Round generation (`src/domain/scheduler.ts`)

A scored search rather than a fixed table, so it handles 4–16 players on any number of courts:

1. **Sit-outs (fixed rule):** only players with the fewest sit-outs may sit out, so nobody sits out
   twice before everyone has sat out once. Among equals, whoever sat out longest ago goes first.
2. **Partners:** heavily penalised by how far a pairing's count is above the least-used pairing,
   giving partner cycles. Partnering the same person two rounds running is effectively forbidden.
   When everyone plays every round, a look-ahead check makes sure the current cycle can still be
   completed exactly (8 players: 7 rounds with every pair once, 14 rounds with every pair twice).
3. **Opponents:** repeat opponents and identical matches carry smaller penalties.

Hundreds of random arrangements are each improved by swapping players and the cheapest is kept, so
each cycle comes out in a different order.

Americano pairings don't depend on scores, so generated rounds never change when a score is edited.
A Mexicano format would generate each round from the current leaderboard and could sit alongside
this scheduler.

### Leaderboard (`src/domain/leaderboard.ts`)

Always calculated from stored match results, never from running totals. Ranked by average points per
match, then average points difference per match, then total points. Exact ties share a rank (“3=”).
Players with no matches show “–” and sit at the bottom. A draw counts as no win.

### Note on the test cases

In the 10-player case, editing R1 court 1 to 13-8 leaves A and E level on 11.5 average, +2 per match
and 23 points, behind only J (15.0) and B (14.0). That makes them joint **3rd** (3=), not joint 4th as
the original brief said; the test expects 3=.
