"""Grades every position of the coach's opening lines into variation decks.

A deck is one move number: each card is a position where it is the user's move, reached by a different reply.
Stockfish grades every legal move of every card, so the app can say at once why a move is right, good enough or
wrong, and how a wrong one is punished.

Usage:
    npx vite-node scripts/export-deck-tree.ts
    STOCKFISH=/usr/games/stockfish python decks.py --tree data/deck-tree.json --out ../public/content/decks
"""
from __future__ import annotations

import argparse
import json
import os
import re
from multiprocessing import Pool
from pathlib import Path

import chess
import chess.engine

DEPTH = 14
# A move of the coach's lines is right when it is this close to the engine's best, in centipawns.
RIGHT_MARGIN = 50
# Any other move this close is good, though not the line's.
GOOD_MARGIN = 30
# Positions are grouped by move number; a move number with fewer cards joins the next one.
MIN_DECK = 4
# A note that says a better move was there marks a move as second best, whatever the engine's margin.
SECOND_BEST = re.compile(r"was (better|stronger)|better was|is dubious", re.I)
VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
# How far the punishing line is shown and played out to count material.
SHOWN_PLIES = 3
COUNTED_PLIES = (4, 6)


def material(board: chess.Board, color: chess.Color) -> int:
    return sum(VALUES.get(p.piece_type, 0) * (1 if p.color == color else -1) for p in board.piece_map().values())


def material_lost(board: chess.Board, pv: list[chess.Move]) -> int:
    """What the line costs the side to move, once captures have been answered: the smaller loss after 4 and 6 plies."""
    me = board.turn
    start = material(board, me)
    after = []
    b = board.copy()
    for move in pv[: max(COUNTED_PLIES)]:
        b.push(move)
        after.append(material(b, me) - start)
    if not after:
        return 0
    counted = [after[min(n, len(after)) - 1] for n in COUNTED_PLIES]
    return max(0, -max(counted))


def san_line(board: chess.Board, pv: list[chess.Move], plies: int = SHOWN_PLIES) -> list[str]:
    b = board.copy()
    out = []
    for move in pv[:plies]:
        out.append(b.san(move))
        b.push(move)
    return out


def grade_moves(tree_moves: dict[str, str | None], scores: dict[str, int]) -> dict[str, str]:
    """right, good or wrong for each move, from the coach's moves and each move's score for the side to move."""
    best = max(scores.values())
    rights = [m for m in tree_moves if m in scores and best - scores[m] <= RIGHT_MARGIN]
    # A line's move the coach's own note calls second best is not right, as long as another one is.
    flagged = [m for m in rights if tree_moves[m] and SECOND_BEST.search(tree_moves[m])]
    if flagged and len(flagged) < len(rights):
        rights = [m for m in rights if m not in flagged]
    if not rights:
        rights = [min((m for m in tree_moves if m in scores), key=lambda m: best - scores[m])]
    grades = {}
    for san, score in scores.items():
        if san in rights:
            grades[san] = "right"
        elif best - score <= GOOD_MARGIN:
            grades[san] = "good"
        else:
            grades[san] = "wrong"
    return grades


def group_decks(cards: list[dict]) -> list[dict]:
    """One deck per move number, in order; a move number with too few cards is put with the next."""
    by_move: dict[int, list[dict]] = {}
    for card in cards:
        by_move.setdefault(card["moveNo"], []).append(card)
    decks: list[dict] = []
    pending: list[dict] = []
    pending_moves: list[int] = []
    for move in sorted(by_move):
        pending += by_move[move]
        pending_moves.append(move)
        if len(pending) >= MIN_DECK:
            decks.append({"id": f"move-{pending_moves[-1]}", "moves": pending_moves, "cards": pending})
            pending, pending_moves = [], []
    if pending:
        if decks:
            decks[-1]["cards"] += pending
            decks[-1]["moves"] += pending_moves
        else:
            decks.append({"id": f"move-{pending_moves[-1]}", "moves": pending_moves, "cards": pending})
    return decks


_engine: chess.engine.SimpleEngine | None = None


def _start_engine() -> None:
    global _engine
    _engine = chess.engine.SimpleEngine.popen_uci(os.environ.get("STOCKFISH", "stockfish"))
    _engine.configure({"Threads": 1, "Hash": 64})


def card_of(node: dict) -> dict:
    board = chess.Board(node["fen"])
    me = board.turn
    legal = list(board.legal_moves)
    infos = _engine.analyse(board, chess.engine.Limit(depth=DEPTH), multipv=len(legal))
    lines = {}
    for info in infos:
        if "pv" in info:
            lines[info["pv"][0]] = (info["score"].pov(me).score(mate_score=10000), info["pv"])
    scores = {board.san(m): lines[m][0] for m in lines}
    tree_moves = {s: n for s, n in node["moves"].items() if s in scores}
    grades = grade_moves(tree_moves, scores)
    best = max(scores.values())
    moves = []
    for move, (score, pv) in sorted(lines.items(), key=lambda kv: -kv[1][0]):
        san = board.san(move)
        row = {"uci": move.uci(), "san": san, "grade": grades[san], "loss": max(0, best - score)}
        # The coach's note goes with every move the lines play: why it is right, or the trap a wrong one walks into.
        if tree_moves.get(san):
            row["note"] = tree_moves[san]
        if grades[san] == "wrong":
            row["line"] = san_line(board, pv)
            lost = material_lost(board, pv)
            if lost:
                row["lost"] = lost
            if score <= -9000:
                row["mate"] = True
        moves.append(row)
    last_board = chess.Board()
    for san in node["line"][:-1]:
        last_board.push_san(san)
    last = last_board.parse_san(node["line"][-1])
    return {
        "id": " ".join(board.fen().split(" ")[:4]),
        "fen": board.fen(),
        "line": node["line"],
        "name": node["name"],
        "moveNo": board.fullmove_number,
        "lastUci": last.uci(),
        "moves": moves,
    }


def add_notes(deck_file: dict, nodes: list[dict]) -> int:
    """Puts the coach's notes on the moves of a graded file, for files graded before notes went on every move."""
    notes = {" ".join(n["fen"].split(" ")[:4]): n["moves"] for n in nodes}
    added = 0
    for deck in deck_file["decks"]:
        for card in deck["cards"]:
            for row in card["moves"]:
                note = notes.get(card["id"], {}).get(row["san"])
                if note and row.get("note") != note:
                    row["note"] = note
                    added += 1
    return added


def build(tree_path: str, out_dir: str, workers: int) -> None:
    tree = json.loads(Path(tree_path).read_text())
    Path(out_dir).mkdir(parents=True, exist_ok=True)
    for opening, data in tree.items():
        nodes = [n for n in data["nodes"] if n["line"]]
        with Pool(workers, initializer=_start_engine) as pool:
            cards = pool.map(card_of, nodes, chunksize=4)
        cards.sort(key=lambda c: (c["moveNo"], c["line"]))
        out = {"opening": opening, "side": data["side"], "depth": DEPTH, "decks": group_decks(cards)}
        Path(out_dir, f"{opening}.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
        print(opening, ", ".join(f"{d['id']}: {len(d['cards'])}" for d in out["decks"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--tree", default="data/deck-tree.json")
    parser.add_argument("--out", default="../public/content/decks")
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    parser.add_argument("--notes-only", action="store_true", help="only put the coach's notes on already graded files")
    args = parser.parse_args()
    if args.notes_only:
        tree = json.loads(Path(args.tree).read_text())
        for opening, data in tree.items():
            path = Path(args.out, f"{opening}.json")
            if path.exists():
                graded = json.loads(path.read_text())
                print(opening, add_notes(graded, data["nodes"]), "notes added")
                path.write_text(json.dumps(graded, separators=(",", ":"), ensure_ascii=False))
    else:
        build(args.tree, args.out, args.workers)
