import chess

from explorer_tree import Repertoire, build


def entry(san, uci, games, name=None):
    return {"san": san, "uci": uci, "white": games, "draws": 0, "black": 0, "opening": {"name": name} if name else None}


class FakeExplorer:
    """Masters counts after 1.e4: Black's moves, then White's replies to 1...c5."""

    DATA = {
        "e2e4": [entry("c5", "c7c5", 900, "Sicilian Defense"), entry("e5", "e7e5", 100)],
        "e2e4,c7c5": [entry("Nf3", "g1f3", 800), entry("Nc3", "b1c3", 150), entry("b3", "b2b3", 2)],
        "e2e4,c7c5,g1f3": [entry("Nc6", "b8c6", 500), entry("d6", "d7d6", 400)],
        "e2e4,c7c5,b1c3": [entry("Nc6", "b8c6", 100)],
    }

    def moves(self, ucis):
        moves = self.DATA.get(",".join(ucis), [])
        return {"white": sum(m["white"] for m in moves), "draws": 0, "black": 0, "moves": moves}


REP = Repertoire(side=chess.BLACK, start=["e4"], fixed={"e4": "c5", "e4 c5 Nf3": "d6"}, last_move=2, share=0.05, min_games=10, wide_until=1)


def nodes_by_line(nodes):
    return {" ".join(n["line"]): n for n in nodes}


def test_the_user_plays_the_fixed_move_else_the_masters_favourite(monkeypatch):
    monkeypatch.setattr("explorer_tree.NOTES", {"test": {"e4 c5 Nf3 d6": "2...d6 keeps the knight off e5."}})
    nodes = nodes_by_line(build("test", REP, FakeExplorer()))
    assert nodes["e4"]["moves"] == {"c5": None}
    assert nodes["e4 c5 Nf3"]["moves"] == {"d6": "2...d6 keeps the knight off e5."}
    assert nodes["e4 c5 Nc3"]["moves"] == {"Nc6": None}


def test_rare_replies_are_dropped_and_the_tree_stops_at_the_last_move(monkeypatch):
    monkeypatch.setattr("explorer_tree.NOTES", {"test": {}})
    nodes = nodes_by_line(build("test", REP, FakeExplorer()))
    assert "e4 c5 b3" not in nodes  # 2 games of 952 is under the 5% share
    assert set(nodes) == {"e4", "e4 c5 Nf3", "e4 c5 Nc3"}
    assert nodes["e4 c5 Nf3"]["name"] == "Sicilian Defense"


def test_renote_puts_the_current_notes_on_a_built_tree(monkeypatch):
    from explorer_tree import renote

    monkeypatch.setattr("explorer_tree.NOTES", {"test": {"e4 c5": "1...c5 fights for d4."}})
    tree = {"test": {"side": "b", "nodes": [{"line": ["e4"], "moves": {"c5": None}}, {"line": ["e4", "c5", "Nf3"], "moves": {"d6": "old"}}]}}
    renote(tree)
    assert tree["test"]["nodes"][0]["moves"] == {"c5": "1...c5 fights for d4."}
    assert tree["test"]["nodes"][1]["moves"] == {"d6": None}


def test_each_move_number_keeps_the_lines_met_most_up_to_its_cap():
    rep = Repertoire(side=chess.BLACK, start=["e4"], fixed={"e4": "c5"}, last_move=2, share=0.0, min_games=1, wide_until=0, per_move=2)
    nodes = nodes_by_line(build("test", rep, FakeExplorer()))
    # Move 2 has three replies to 1...c5; the cap keeps the two played most.
    assert sorted(nodes) == ["e4", "e4 c5 Nc3", "e4 c5 Nf3"]


def test_the_course_move_and_its_notes_come_from_the_position():
    board = chess.Board()
    for san in ["e4", "c5", "Nf3"]:
        board.push_san(san)
    epd = " ".join(board.fen().split(" ")[:4])
    rep = Repertoire(
        side=chess.BLACK, start=["e4"], fixed={"e4": "c5"}, last_move=2, share=0.05, min_games=10, wide_until=1,
        course={epd: {"Nc6": "2...Nc6 develops.", "d6": "2...d6 is the other main move."}},
    )
    nodes = nodes_by_line(build("test", rep, FakeExplorer()))
    assert nodes["e4 c5 Nf3"]["moves"] == {"Nc6": "2...Nc6 develops.", "d6": "2...d6 is the other main move."}


def test_the_course_positions_are_cards_even_where_masters_never_go():
    board = chess.Board()
    for san in ["e4", "c5", "b3"]:
        board.push_san(san)
    node = {"line": ["e4", "c5", "b3"], "fen": board.fen(), "name": "Sicilian", "moves": {"Nc6": "2...Nc6 develops."}}
    rep = Repertoire(side=chess.BLACK, start=["e4"], fixed={"e4": "c5"}, last_move=2, share=0.05, min_games=10, wide_until=1, course_nodes=[node])
    nodes = nodes_by_line(build("test", rep, FakeExplorer()))
    assert nodes["e4 c5 b3"] is node
