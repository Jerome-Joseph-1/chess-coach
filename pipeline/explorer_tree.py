"""Builds deck trees for openings whose lines are too many to write by hand, from the Lichess masters database.

At the user's move the tree plays the repertoire move: a fixed choice where the opening is defined (5...a6 in the
Najdorf, 2.c4 in the Queen's Gambit), otherwise the masters' most played move. At the opponent's move it keeps every
reply played often enough. decks.py then grades each position with Stockfish, so a masters' move the engine dislikes
is not taught as right. The coach's notes come from deck_notes.py, keyed by the moves from the start.

Usage:
    python explorer_tree.py --out data/explorer-tree.json
    STOCKFISH=/usr/games/stockfish python decks.py --tree data/explorer-tree.json
"""
from __future__ import annotations

import argparse
import json
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

import chess

from deck_notes import NOTES

EXPLORER = "https://explorer.lichess.ovh/masters"
CACHE = Path(__file__).parent / "data" / "explorer-cache.json"


@dataclass
class Repertoire:
    side: chess.Color
    # The moves every line starts with; the tree begins where they end.
    start: list[str]
    # Fixed choices at the user's move, keyed by the moves from the start ("e4 c5 Nf3" -> "d6").
    fixed: dict[str, str]
    # The last move number the tree goes to (the user's move of that number is still in it).
    last_move: int
    # An opponent's reply is kept when it has this share of the games at its position...
    share: float = 0.06
    # ...and at least this many games, while the user's move number is at most `wide_until`, where rarer replies
    # (gambits and sidelines club players meet) are kept down to `wide_share`.
    min_games: int = 40
    wide_until: int = 3
    wide_share: float = 0.004
    extra: dict[str, list[str]] = field(default_factory=dict)


REPERTOIRES = {
    "najdorf": Repertoire(
        side=chess.BLACK,
        start=["e4"],
        fixed={
            "e4": "c5",
            "e4 c5 Nf3": "d6",
            "e4 c5 Nc3": "d6",
            "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3": "a6",
            # The Morra: decline with a solid move rather than take the pawn into a lead in development.
            "e4 c5 d4": "cxd4",
            "e4 c5 d4 cxd4 c3": "Nf6",
        },
        last_move=10,
        share=0.07,
        min_games=60,
        wide_until=2,
        # Moves club players often try that the masters rarely play.
        extra={
            "e4 c5": ["Bc4", "Qh5", "b4", "f4"],
            "e4 c5 Nf3 d6": ["Bc4"],
            "e4 c5 Nf3 d6 d4 cxd4": ["Qxd4"],
            # The Najdorf's main 6th moves, each played in thousands of master games.
            "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6": ["Bc4", "f3", "f4", "g3", "a4"],
        },
    ),
    "queens-gambit": Repertoire(
        side=chess.WHITE,
        start=[],
        fixed={
            "": "d4",
            "d4 d5": "c4",
            "d4 Nf6": "c4",
            "d4 e6": "c4",
            "d4 f5": "c4",
            "d4 d6": "c4",
            "d4 g6": "c4",
            "d4 c5": "d5",
            "d4 Nc6": "c4",
            "d4 b6": "c4",
            "d4 e5": "dxe5",
            # Against the Nimzo-Indian the queen on c2 keeps the pawns whole: the plainest plan to learn.
            "d4 Nf6 c4 e6 Nc3 Bb4": "Qc2",
        },
        last_move=8,
        share=0.08,
        min_games=60,
        wide_until=1,
        extra={"d4 d5 c4": ["Nc6", "e5"], "d4": ["e5"]},
    ),
}


class Explorer:
    def __init__(self) -> None:
        self.cache: dict[str, dict] = json.loads(CACHE.read_text()) if CACHE.exists() else {}
        self.fetched = 0

    def moves(self, ucis: list[str]) -> dict:
        key = ",".join(ucis)
        if key not in self.cache:
            url = f"{EXPLORER}?{urllib.parse.urlencode({'play': key, 'moves': 30, 'topGames': 0, 'recentGames': 0})}"
            for attempt in range(6):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": "opening-deck-builder"})
                    with urllib.request.urlopen(req, timeout=15) as r:
                        self.cache[key] = json.load(r)
                    break
                except Exception as e:  # rate limit (429) or a dropped connection: wait a minute and try again
                    print(f"  retry {attempt + 1} after {e}", flush=True)
                    time.sleep(65)
            else:
                raise RuntimeError(f"explorer failed for {key}")
            self.fetched += 1
            if self.fetched % 10 == 0:
                self.save()
            print(f"  {self.fetched} fetched: {key}", flush=True)
            time.sleep(2)
        return self.cache[key]

    def save(self) -> None:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(self.cache))


def total(entry: dict) -> int:
    return entry["white"] + entry["draws"] + entry["black"]


def build(opening: str, rep: Repertoire, explorer: Explorer) -> list[dict]:
    nodes: dict[str, dict] = {}
    names: dict[str, str] = {}

    def walk(board: chess.Board, sans: list[str], name: str | None) -> None:
        key = " ".join(sans)
        # The user's next move number: after the opponent's move as White it is the next one.
        next_move = board.fullmove_number + (1 if board.turn == chess.BLACK and rep.side == chess.WHITE else 0)
        if next_move > rep.last_move:
            return
        data = explorer.moves([m.uci() for m in board.move_stack])
        if board.turn == rep.side:
            san = rep.fixed.get(key)
            if san is None:
                if not data["moves"]:
                    return
                san = data["moves"][0]["san"]
            epd = board.epd()
            if epd in nodes:  # another move order already reached it
                return
            nodes[epd] = {"line": list(sans), "fen": board.fen(), "name": name, "moves": {san: NOTES[opening].get(f"{key} {san}".strip())}}
            move = board.parse_san(san)
            played = next((m for m in data["moves"] if m["uci"] == move.uci()), None)
            board.push(move)
            walk(board, sans + [san], (played or {}).get("opening", {}) and played["opening"]["name"] or name)
            board.pop()
            return
        games = total(data)
        wide = board.fullmove_number <= rep.wide_until
        replies = [
            m["san"]
            for m in data["moves"]
            if total(m) >= (1 if wide else rep.min_games) and total(m) >= games * (rep.wide_share if wide else rep.share)
        ]
        for san in rep.extra.get(key, []):
            if san not in replies:
                replies.append(san)
        by_san = {m["san"]: m for m in data["moves"]}
        for san in replies:
            move = board.parse_san(san)
            board.push(move)
            opening_name = (by_san.get(san, {}).get("opening") or {}).get("name") or name
            walk(board, sans + [san], opening_name)
            board.pop()

    board = chess.Board()
    for san in rep.start:
        board.push_san(san)
    walk(board, list(rep.start), None)
    return list(nodes.values())


def renote(tree: dict) -> None:
    """Puts the notes of deck_notes.py on a built tree's moves, so notes can change without fetching again."""
    for opening, entry in tree.items():
        for node in entry["nodes"]:
            for san in node["moves"]:
                node["moves"][san] = NOTES[opening].get(" ".join(node["line"] + [san]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/explorer-tree.json")
    ap.add_argument("--only", nargs="*", default=list(REPERTOIRES))
    ap.add_argument("--renote", action="store_true", help="only put the current notes on the tree in --out")
    args = ap.parse_args()
    if args.renote:
        tree = json.loads(Path(args.out).read_text())
        renote(tree)
        Path(args.out).write_text(json.dumps(tree))
        for opening, entry in tree.items():
            print(f"{opening}: {sum(1 for n in entry['nodes'] for v in n['moves'].values() if v)} notes")
        return
    explorer = Explorer()
    tree = {}
    for opening in args.only:
        rep = REPERTOIRES[opening]
        nodes = build(opening, rep, explorer)
        explorer.save()
        tree[opening] = {"side": "w" if rep.side == chess.WHITE else "b", "nodes": nodes}
        noted = sum(1 for n in nodes for v in n["moves"].values() if v)
        print(f"{opening}: {len(nodes)} positions, {noted} with notes ({explorer.fetched} fetched)")
    Path(args.out).write_text(json.dumps(tree))


if __name__ == "__main__":
    main()
