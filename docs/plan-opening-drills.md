# Plan: Opening Drills

Fast, card-style drills on an opening. **A deck is one move number. Each card in it is a different reply by the opponent, and the right move changes with that reply.**

Example, Caro-Kann move 3:

| They played | You play |
|---|---|
| 3.Nc3 | 3...dxe4 |
| 3.e5 | 3...Bf5 |
| 3.exd5 | 3...cxd5 |
| 3.f3 | 3...e6 |
| 3.d3 (after 2.Nf3) | 3...Bg4 |
| 3.Nd2 (after 2.d3) | 3...e5 |

**New variations are taught before they are tested.** The first time a card comes up it is marked NEW:
- an arrow shows the best move, with why it is best (the coach's note);
- below it, the one or two tempting moves not to play, with Stockfish's refutation. The move that is right in a *different* variation comes first: *"Not 3...Bg4: it's the move against 3.Nf3. Here it loses a piece for a pawn: 3...Bg4 4.Qxg4."*;
- other good moves, if any;
- you play the move yourself to lock it in.

New cards come three at a time: three are taught, then those three are quizzed, shuffled. Cards you have learned before are mixed in as quiz cards. Next session, learned variations are quiz-only.

Quiz cards are dealt shuffled and at speed:
- **Right:** the card flies away and the next variation is already underneath. A one-line reason stays on screen.
- **Wrong:** the card shakes, and Stockfish's refutation of your move is shown. If your move is right in a different variation, it says so: *"…is the move against 3.e5. Against 3.Nc3 it…"* Then the right move and its reason, and the card goes back into the deck four cards later.

Once a deck is at 90% right on the first try, the next move number's deck opens. Missed cards come back the next day, then spaced out over the following days.

Interactive demo: the "Opening Drills — demo" canvas, whose positions and reasons were graded with Stockfish 16 at depth 14.

**Built.** The decks are in the app on the Course tab (one list per opening). They use the lesson screen's frame, board and coach bubble. To rebuild the deck files after the coach's lines change:

```
npx vite-node scripts/export-deck-tree.ts
cd pipeline && STOCKFISH=/usr/games/stockfish python decks.py
```

This writes `public/content/decks/<opening>.json`, about 95 KB gzipped each. Grading takes about 20 minutes on 4 cores.

The Sicilian Najdorf (Black) and the Queen's Gambit (White) are decks only: their lines come from the Lichess masters database, not from `notes.ts`, and the Course tab lists them under the course opening of the same side. To rebuild them:

```
cd pipeline
python explorer_tree.py --only najdorf --out data/najdorf-tree.json      # fetches, cached in data/explorer-cache.json
STOCKFISH=/usr/games/stockfish python decks.py --tree data/najdorf-tree.json
# after changing deck_notes.py: re-note the tree, then the deck file, without fetching or grading
python explorer_tree.py --renote --out data/najdorf-tree.json && python decks.py --tree data/najdorf-tree.json --notes-only
```

## What exists to build on

| Need | Already in the app |
|---|---|
| Positions and the right moves | `src/opening/notes.ts`: the coach's tree (`FAMILIES`) for the Italian (White) and the Caro-Kann (Black), with a reason written for each move |
| Why a move is wrong | `src/engine/explain.ts` (`shortReason`, `verdict`) plus Stockfish 19 running in the browser (`src/engine/engine.ts`) |
| Spaced repetition | `src/progress/srs.ts`: day boxes 1 / 3 / 7 / 21 / 30 |
| Board, sounds, rewards | `src/board/*`, `src/ui/*` |

Positions in the tree where it is your move:

| Move no. | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Total |
|---|---|---|---|---|---|---|---|---|---|
| Italian (White) | 1 | 1 | 1 | 8 | 69 | 64 | 48 | 31 | **223** |
| Caro-Kann (Black) | 1 | 10 | 27 | 62 | 110 | 34 | 17 | 4 | **265** |

## Decisions

1. **Cards come from the coach's tree.** Version 1 adds no new opening data: every position where it's your move becomes a card. Opponent variations are the branches already in the tree.
2. **Right, fine, wrong.**
   - Any move the tree gives for that position counts as right. 56 Italian and 58 Caro-Kann positions have more than one.
   - A move Stockfish rates within 0.3 pawns of the best is marked *fine, but not our line*: it isn't counted as a miss, and the card shows the tree's move.
   - Anything else is wrong.
3. **Decks by move number** replace bands of moves. Very early moves where only one position exists (Italian moves 1–3) are folded into the first deck that has variety. *(The earlier band plan, kept for reference:)* the ladder groups move numbers into bands, because moves 1–3 give only one card each:
   - Band A: moves 1–4
   - Band B: move 5
   - Band C: move 6
   - Band D: moves 7–8

   A band opens when every card in the band before it is *learned*: answered right 3 times in a row. That can happen within one session, so the pace stays fast.
4. **Two kinds of repetition**:
   - *Within a session (learning steps):* a missed card comes back 3–5 cards later and again near the end of the session.
   - *Across days:* a learned card goes into the existing day boxes (1 → 3 → 7 → 21 days). A miss sends it back to learning.

   Drill data has its own storage key, so game reviews aren't touched, and it is included in backups.
5. **Opening rating (one per opening)**:
   - You start at 800.
   - Each card has a rating: 700 + 100 × move number, +150 if the position holds a known trap or bait move from `traps.json`.
   - After each answer: Elo update with expected = 1/(1+10^((card − you)/400)). K = 32 for your first 100 answers, then 16. Right = 1, wrong = 0, *fine* = 0.5.
   - You see the rating after every session. It moves only with first answers, not repeats within a session.
6. **Stages by rating** (after the decks; two-move cards come later, with the same deck format):
   - **Stage 1, single move.** From 800.
   - **Stage 2, two moves.** From **1200**, and only once bands A–B are learned. You play your move, the opponent replies down a branch of the tree, then you play again; both moves must be right. Single-move reviews still come up.
   - **Stage 3, whole line.** From **1500**. You play a line to its end and the opponent varies each time.
7. **Why a move is wrong**:
   - The right move and its reason from the tree show at once.
   - The wrong-move reason then comes from the in-browser Stockfish at about depth 14 through `explain.ts`, and appears within about a second. For example: *"Nxe5? loses the knight: …Qd4 forks e5 and f2."*
   - Reasons are cached per position and move, so a repeat is instant and works offline.
   - Computing them ahead of time in `pipeline/` can come later if live engine time feels slow.
8. **Fast-paced screen**:
   - Board, rating, and a session bar of about 20 cards.
   - Right: a green flash and one line of why, then the next card after about 0.8 s (tap to stop and read).
   - Wrong: the move snaps back, an arrow shows the right move, two lines explain it (why yours fails, why theirs works), then tap **Next**.
   - No pause sheets and no hint ladder.
9. **Where it lives**:
   - Route `#/drill/:opening`.
   - A **Drill** tab, making five tabs.
   - An "Opening drill: N due" card on Today.

## Build order

| # | Step | Contents | Tests |
|---|---|---|---|
| 1 | Card tree | `src/drill/tree.ts`: `FAMILIES` → cards (position, side, moves accepted, reason per move, move no., band, rating, child positions for stage 2) | unit tests: counts by band match the table above; every card's moves are legal |
| 2 | Scheduler | `src/drill/schedule.ts`: learning steps, day boxes, band unlock, opening rating, session builder (reviews due first, up to 60%, then new cards from the open band, misses requeued) | unit tests with a fake clock |
| 3 | Storage | drill state in `progress/`, in backup and restore | extend backup tests |
| 4 | Drill screen | `src/screens/Drill.tsx`: single-move cards, right / fine / wrong feedback, engine reason with cache, session summary with rating change | component tests + one Playwright run through a session |
| 5 | Entry points | tab, Today card, link from Course | e2e |
| 6 | Stage 2 | two-move puzzles, unlocked by the rating gate | unit + e2e |
| 7 | Stage 3 + Progress | whole-line runs; a rating chart and band map on Progress | — |

Steps 1–5 give a usable single-move drill. Step 6 adds the two-move puzzles you asked for.

## Defaults you may want to change

- Session length 20 cards
- Learned = 3 right in a row
- Stage 2 at 1200, stage 3 at 1500
- Fine = within 0.3 pawns
- Five tabs rather than putting Drill inside Course

## More openings: two for White, two for Black

| Side | Opening | Why this one | What it covers |
|---|---|---|---|
| White | **Ruy Lopez** (1.e4 e5 2.Nf3 Nc6 3.Bb5) | Starts like the Italian, so the first three moves are already learned; it's the main alternative to 3.Bc4 | 1...e5 2...Nc6 |
| White | **Queen's Gambit** (1.d4 d5 2.c4) | Your 1.d4 opening, for games that are about the centre rather than the attack on f7 | 1...d5, with the London setup as the answer to 1...Nf6 sidelines |
| Black | **King's Indian Defence** (…Nf6, …g6, …Bg7, …d6, …O-O) | One setup against almost anything: 1.d4, 1.c4, 1.Nf3, 1.g3. Against 1.e4 the same setup is the Pirc. Many lines: Classical, Sämisch, Four Pawns, Fianchetto, Averbakh | everything except 1.e4 (and 1.e4 through the Pirc) |
| Black | **Sicilian Najdorf** (1.e4 c5 … 5...a6) | The sharpest answer to 1.e4, with a huge number of lines, so it's what drills are for: 6.Be3, 6.Bg5, 6.Be2, 6.Bc4, 6.h3, plus the Alapin and the other anti-Sicilians | 1.e4 |

That leaves Black two answers to 1.e4 (Caro-Kann for solid games, Najdorf for sharp ones) and one setup for everything else.

### These openings are too big to write by hand

Today's coach tree (`notes.ts`) is hand-written: 38 families and about 500 positions. The Najdorf and the King's Indian come to thousands. So the trees are built by the pipeline, and a person writes only the plans:

1. **Lines from games.** The pipeline reads a game database (Lichess games around the target ratings, plus master games for the main lines). It keeps each opponent move that is played at least about 3% of the time, up to move 10–12. That frequency also says how often a card comes up: common replies first.
2. **Our moves from the engine.** In each position where it's your move, the repertoire move is graded by Stockfish at depth 20, as the pipeline already does for the lessons. A tree move the engine rates badly is dropped; the Blackburne Shilling position in today's tree holds the trap move 4.Nxe5 as well as the good ones. If the engine prefers a move nobody plays, the position is flagged for review.
3. **Reasons.** A template plus the engine explains the right move's idea and each common wrong move's refutation, worked out ahead of time, so the app works offline. Each family's plan, a few sentences each, is written and checked by a person, as for the Italian and Caro-Kann today.
4. **Catalog.** `OPENINGS` gains `ruy-lopez`, `queens-gambit`, `kings-indian` and `najdorf`. Bands are set per opening (the Najdorf starts at move 5), and the drill screen gets the existing opening switch.

Order: build the drill on the two existing openings first (steps 1–6 above). Then the tree-building pipeline, then the four openings, one at a time: King's Indian, Najdorf, Ruy Lopez, Queen's Gambit.
