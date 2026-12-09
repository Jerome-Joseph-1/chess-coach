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
import heapq
import itertools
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
# The course's own lines (scripts/export-deck-tree.ts): their moves are the repertoire of the openings with a course.
COURSE_TREE = Path(__file__).parent / "data" / "deck-tree.json"
# Between two fetches: the explorer answers about 40 a minute before it asks to wait.
PAUSE_S = 1.2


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
    # The most cards a move number's deck takes: the positions reached most often in master games come first.
    per_move: int = 150
    # The course's moves by position (EPD -> {san: note}, the repertoire move first), for the openings with a course.
    course: dict[str, dict[str, str | None]] = field(default_factory=dict)
    # The course's own positions: each is a card whether or not masters reach it, since club players do.
    course_nodes: list[dict] = field(default_factory=list)


def epd_of(board: chess.Board) -> str:
    return " ".join(board.fen().split(" ")[:4])


def course_repertoire(opening: str, start: list[str], last_move: int, wide_until: int) -> Repertoire:
    """A repertoire from the course's lines: its move where the course has the position, the masters' elsewhere."""
    entry = json.loads(COURSE_TREE.read_text())[opening]
    course = {" ".join(n["fen"].split(" ")[:4]): n["moves"] for n in entry["nodes"]}
    side = chess.WHITE if entry["side"] == "w" else chess.BLACK
    # Club lines the masters rarely play thin out fast in their games: rarer replies are kept than for the others.
    return Repertoire(
        side=side, start=start, fixed={}, last_move=last_move, share=0.005, min_games=3, wide_until=wide_until,
        course=course, course_nodes=entry["nodes"],
    )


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
        share=0.01,
        min_games=10,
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
        share=0.01,
        min_games=10,
        wide_until=1,
        extra={"d4 d5 c4": ["Nc6", "e5"], "d4": ["e5"]},
    ),
}


# The openings with a course: built from its lines when run, so the course file is only read for them.
COURSES = {
    # From 3...: the course's 1...e5 2...Nc6 lines, then every Black third move and on.
    "italian": lambda: course_repertoire("italian", ["e4", "e5", "Nf3", "Nc6", "Bc4"], last_move=8, wide_until=3),
    # From 2.: every White second move after 1.e4 c6.
    "caro-kann": lambda: course_repertoire("caro-kann", ["e4", "c6"], last_move=8, wide_until=2),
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
            time.sleep(PAUSE_S)
        return self.cache[key]

    def save(self) -> None:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(self.cache))


def total(entry: dict) -> int:
    return entry["white"] + entry["draws"] + entry["black"]


def build(opening: str, rep: Repertoire, explorer: Explorer) -> list[dict]:
    """Best first: the positions master games reach most often, until each move number's deck has `per_move` cards.

    A position's weight is the share of the games from the start that reach it. Popping the heaviest first fills
    every deck with the lines met most, and a deck that is full stops the lines through it from being fetched.
    """
    nodes: dict[str, dict] = {}
    per_move: dict[int, int] = {}
    order = itertools.count()
    heap: list[tuple[float, int, list[str], str | None]] = []

    def user_move_no(board: chess.Board) -> int:
        """The number of the user's next move, from a position with either side to move."""
        if board.turn == rep.side:
            return board.fullmove_number
        return board.fullmove_number + (1 if rep.side == chess.WHITE else 0)

    def play(sans: list[str]) -> chess.Board:
        board = chess.Board()
        for san in sans:
            board.push_san(san)
        return board

    def our_move(board: chess.Board, key: str) -> tuple[str | None, dict[str, str | None], str | None]:
        """The repertoire move, the notes for the position's moves, and the opening name after the move."""
        course = rep.course.get(epd_of(board))
        if course:
            return next(iter(course)), dict(course), None
        san = rep.fixed.get(key)
        name = None
        if san is None or not rep.course:
            data = explorer.moves([m.uci() for m in board.move_stack])
            if san is None:
                if not data["moves"]:
                    return None, {}, None
                san = data["moves"][0]["san"]
            uci = board.parse_san(san).uci()
            played = next((m for m in data["moves"] if m["uci"] == uci), None)
            name = ((played or {}).get("opening") or {}).get("name")
        return san, {san: NOTES.get(opening, {}).get(f"{key} {san}".strip())}, name

    heapq.heappush(heap, (-1.0, next(order), list(rep.start), None))
    while heap:
        neg, _, sans, name = heapq.heappop(heap)
        weight = -neg
        board = play(sans)
        key = " ".join(sans)
        number = user_move_no(board)
        if number > rep.last_move or per_move.get(number, 0) >= rep.per_move:
            continue
        if board.turn == rep.side:
            epd = epd_of(board)
            if epd in nodes:  # another move order already reached it
                continue
            san, notes, after_name = our_move(board, key)
            if san is None:
                continue
            nodes[epd] = {"line": list(sans), "fen": board.fen(), "name": name, "moves": notes}
            per_move[number] = per_move.get(number, 0) + 1
            heapq.heappush(heap, (-weight, next(order), sans + [san], after_name or name))
            continue
        data = explorer.moves([m.uci() for m in board.move_stack])
        games = total(data)
        wide = board.fullmove_number <= rep.wide_until
        by_san = {m["san"]: m for m in data["moves"]}
        replies = {
            m["san"]: total(m) / games
            for m in data["moves"]
            if total(m) >= (1 if wide else rep.min_games) and total(m) >= games * (rep.wide_share if wide else rep.share)
        }
        for san in rep.extra.get(key, []):
            replies.setdefault(san, max(replies.get(san, 0), rep.wide_share))
        for san, share in replies.items():
            reply_name = ((by_san.get(san) or {}).get("opening") or {}).get("name") or name
            heapq.heappush(heap, (-weight * share, next(order), sans + [san], reply_name))
    for node in rep.course_nodes:
        line = node["line"]
        if len(line) <= len(rep.start) or line[: len(rep.start)] != rep.start:
            continue
        board = chess.Board(node["fen"])
        if user_move_no(board) <= rep.last_move:
            nodes.setdefault(epd_of(board), node)
    return list(nodes.values())


def renote(tree: dict) -> None:
    """Puts the notes of deck_notes.py on a built tree's moves, so notes can change without fetching again."""
    for opening, entry in tree.items():
        if opening not in NOTES:  # the course's notes came with its moves
            continue
        for node in entry["nodes"]:
            for san in node["moves"]:
                node["moves"][san] = NOTES[opening].get(" ".join(node["line"] + [san]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/explorer-tree.json")
    ap.add_argument("--only", nargs="*", default=[*REPERTOIRES, *COURSES])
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
        rep = REPERTOIRES[opening] if opening in REPERTOIRES else COURSES[opening]()
        nodes = build(opening, rep, explorer)
        explorer.save()
        tree[opening] = {"side": "w" if rep.side == chess.WHITE else "b", "nodes": nodes}
        noted = sum(1 for n in nodes for v in n["moves"].values() if v)
        print(f"{opening}: {len(nodes)} positions, {noted} with notes ({explorer.fetched} fetched)")
    Path(args.out).write_text(json.dumps(tree))


if __name__ == "__main__":
    main()
