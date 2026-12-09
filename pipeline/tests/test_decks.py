import chess

from decks import MIN_DECK, add_notes, grade_moves, group_decks, material_lost, san_line


def test_a_line_move_close_to_the_best_is_right_and_others_close_are_good():
    scores = {"dxe4": 30, "e6": 10, "Nf6": 5, "h5": -200}
    grades = grade_moves({"dxe4": "takes", "e6": None}, scores)
    assert grades == {"dxe4": "right", "e6": "right", "Nf6": "good", "h5": "wrong"}


def test_a_line_move_far_from_the_best_is_wrong():
    grades = grade_moves({"dxe4": None, "Qxd5": None}, {"dxe4": 20, "Qxd5": -150})
    assert grades["dxe4"] == "right"
    assert grades["Qxd5"] == "wrong"


def test_a_move_the_coach_calls_second_best_is_only_good():
    note = "3...Nf6 lets 4.e5 kick your knight. 3...Bg4 or 3...dxe4 was better."
    grades = grade_moves({"Nf6": note, "Bg4": None}, {"Bg4": 20, "Nf6": 0})
    assert grades == {"Bg4": "right", "Nf6": "good"}


def test_the_coach_s_move_stays_right_when_it_is_the_only_one():
    note = "4.c3 is a bit slow. 4.d4 was better."
    grades = grade_moves({"c3": note}, {"c3": 0, "d4": 20})
    assert grades["c3"] == "right"


def test_the_closest_line_move_is_right_even_when_the_engine_prefers_another():
    grades = grade_moves({"a6": None, "g6": None}, {"dxe4": 50, "a6": -40, "g6": -90})
    assert grades["a6"] == "right"
    assert grades["g6"] == "wrong"


def test_material_lost_counts_after_the_recapture():
    # After 3.Bc4, 3...Qg5?? 4.Nxg5 Nf6 5.Nxf7: the queen and a pawn are gone.
    board = chess.Board("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3")
    pv = [chess.Move.from_uci(u) for u in ["d8g5", "f3g5", "g8f6", "g5f7"]]
    assert material_lost(board, pv) == 10


def test_material_lost_is_zero_for_an_even_trade():
    board = chess.Board("rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2")
    pv = [chess.Move.from_uci(u) for u in ["e4d5", "d8d5", "b1c3", "d5a5"]]
    assert material_lost(board, pv) == 0


def test_san_line_shows_three_plies():
    board = chess.Board()
    pv = [chess.Move.from_uci(u) for u in ["e2e4", "e7e5", "g1f3", "b8c6"]]
    assert san_line(board, pv) == ["e4", "e5", "Nf3"]


def card(move_no):
    return {"moveNo": move_no}


def test_small_move_numbers_join_the_next_deck():
    cards = [card(1)] + [card(2)] + [card(3)] * 8 + [card(4)] * 5
    decks = group_decks(cards)
    assert [d["moves"] for d in decks] == [[1, 2, 3], [4]]
    assert [len(d["cards"]) for d in decks] == [10, 5]
    assert decks[0]["id"] == "move-3"


def test_a_small_last_move_number_joins_the_deck_before():
    cards = [card(4)] * 8 + [card(5)] * (MIN_DECK - 1)
    decks = group_decks(cards)
    assert [d["moves"] for d in decks] == [[4, 5]]


def test_add_notes_puts_the_coach_s_note_on_any_move_the_lines_play():
    fen = "r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4"
    epd = " ".join(fen.split(" ")[:4])
    graded = {"decks": [{"cards": [{"id": epd, "moves": [{"san": "Nxd4", "grade": "right"}, {"san": "Nxe5", "grade": "wrong"}, {"san": "a3", "grade": "wrong"}]}]}]}
    nodes = [{"fen": fen, "moves": {"Nxd4": "trades knights", "Nxe5": "walks into the trap", "O-O": None}}]
    assert add_notes(graded, nodes) == 2
    rows = graded["decks"][0]["cards"][0]["moves"]
    assert [r.get("note") for r in rows] == ["trades knights", "walks into the trap", None]
