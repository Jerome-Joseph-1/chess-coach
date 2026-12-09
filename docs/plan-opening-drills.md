# Plan: Opening Drills

Fast drills on an opening: you see a position, you play your move, and you're told at once whether it was right and why.
You start with single-move cards, one move number at a time. Spaced repetition brings each card back.
Once your opening rating is high enough, the drills become two-move puzzles.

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
3. **The ladder groups move numbers into bands**, because moves 1–3 give only one card each:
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
6. **Stages by rating**:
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
