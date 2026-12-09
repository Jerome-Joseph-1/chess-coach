"""The coach's notes for the openings built by explorer_tree.py, keyed by the moves from the start, the noted move last.

A note says why the move is played, in a sentence or two, to the user. Positions without a note are explained from
the engine's grading in the app.
"""

S = "e4 c5"
OPEN = f"{S} Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3"
NAJ = f"{OPEN} a6"

NAJDORF = {
    S: "1...c5 fights for d4 from the side. If White opens with d4, you trade a wing pawn for a centre pawn and keep two centre pawns of your own.",
    f"{S} Nf3 d6": "2...d6 keeps the knight off e5 and opens a diagonal for your c8 bishop. It is the road to the Najdorf.",
    f"{S} Nf3 d6 d4 cxd4": "3...cxd4 trades your c-pawn for White's d-pawn: you keep two centre pawns against one, and the c-file opens for your rook.",
    f"{S} Nf3 d6 d4 cxd4 Nxd4 Nf6": "4...Nf6 brings a knight out with a threat to e4, so White has no time for c4 and must guard the pawn with Nc3.",
    NAJ: "5...a6 is the Najdorf. It keeps White's pieces off b5, gets ready for ...b5 and ...Bb7, and waits to see White's set-up before you choose ...e5 or ...e6.",
    # 6.Be3: the English Attack.
    f"{NAJ} Be3 e5": "6...e5 kicks the d4 knight and takes your share of the centre. The d5 square is a hole, so your plan is ...Be6 and ...Nbd7 to guard it.",
    f"{NAJ} Be3 e5 Nb3 Be6": "7...Be6 watches d5, the square White wants for a knight, and prepares ...Nbd7, ...Be7 and castling.",
    f"{NAJ} Be3 e5 Nf3 Be7": "7...Be7 gets ready to castle. The f3 knight no longer eyes b5 or f5, so take your time: ...O-O, ...Be6 and ...Nbd7.",
    f"{NAJ} Be3 e5 Nde2 Be7": "7...Be7 prepares castling. The e2 knight is passive; follow with ...Be6, ...Nbd7 and ...O-O.",
    # 6.Bg5: pin and f4.
    f"{NAJ} Bg5 e6": "6...e6 meets the pin calmly: the queen can't be harassed by Nd5, and ...Be7 will break the pin before White's f4-e5 push gets going.",
    f"{NAJ} Bg5 e6 f4 Qb6": "7...Qb6 is the Poisoned Pawn: it hits d4 and b2 at once. Taking on b2 is sharp but sound, and many players avoid this line.",
    f"{NAJ} Bg5 e6 f4 Qb6 Qd2 Qxb2": "8...Qxb2 grabs the pawn. Your queen must get out with ...Qa3 when the rook comes to b1; White gets a lead in development for it.",
    f"{NAJ} Bg5 e6 f4 Qb6 Nb3 Be7": "8...Be7 breaks the pin on f6. With the knight on b3, d4 is no longer attacked, so develop and castle.",
    # 6.Be2: the quiet main line.
    f"{NAJ} Be2 e5": "6...e5 kicks the knight while White plays quietly, and claims the centre. Guard d5 with ...Be6 and ...Nbd7 later.",
    f"{NAJ} Be2 e5 Nb3 Be7": "7...Be7 gets ready to castle. Then ...Be6 and ...Nbd7 cover d5, and ...b5 gains space on the queenside.",
    f"{NAJ} Be2 e5 Nb3 Be7 O-O O-O": "8...O-O tucks your king away. The plan stays the same: ...Be6, ...Nbd7, ...Qc7 and ...b5.",
    f"{NAJ} Be2 e5 Nb3 Be7 Be3 Be6": "8...Be6 covers d5. Castle next; ...Nbd7 and ...Qc7 complete your set-up.",
    # 6.h3: the Adams Attack.
    f"{NAJ} h3 e5": "6...e5 kicks the knight before White's g4 push. White's h3 has made g4 a target for later.",
    f"{NAJ} h3 e5 Nde2 h5": "7...h5 stops g4 for good, so White's planned kingside pawn storm can't start. Your knight on f6 keeps its square.",
    f"{NAJ} h3 e5 Nb3 Be6": "7...Be6 guards d5. If White pushes f4 or g4, ...exf4 or ...h5 hits back.",
    f"{NAJ} h3 e5 Nf3 Be7": "7...Be7 prepares to castle. If White plays g4, ...h6 keeps the knight on f6.",
    # 6.Bc4: the Sozin.
    f"{NAJ} Bc4 e6": "6...e6 blunts the c4 bishop's aim at f7. Next ...b5 kicks it and gains space.",
    f"{NAJ} Bc4 e6 Bb3 b5": "7...b5 gains space and readies ...Bb7, which hits e4. White's bishop on b3 bites on the e6 pawn.",
    # Other 6th moves.
    f"{NAJ} f3 e5": "6...e5 kicks the knight and claims the centre. With f3 played, White wants Be3, Qd2 and g4; ...Be6 and ...h5 slow that down.",
    f"{NAJ} f4 e5": "6...e5 hits the d4 knight and asks White's f-pawn a question. After Nf3, ...Nbd7 and ...Qc7 hold e5.",
    f"{NAJ} g3 e5": "6...e5 kicks the knight while White's bishop is still on f1. Then ...Be7, ...O-O and ...Be6.",
    f"{NAJ} a4 e5": "6...e5 kicks the knight. White's a4 stops ...b5, so your play comes in the centre: ...Be7, ...O-O and ...Be6.",
    # The anti-Sicilians.
    f"{S} Nf3 d6 Bb5+ Bd7": "3...Bd7 blocks the check and offers a trade of bishops. That trade suits you: White's best attacking bishop goes.",
    f"{S} Nf3 d6 d4 cxd4 Qxd4 Nc6": "4...Nc6 gains time on White's queen, which came out early.",
    f"{S} Nf3 d6 d4 cxd4 Qxd4 Nc6 Bb5 Bd7": "5...Bd7 breaks the pin, so White must trade on c6 or retreat.",
    f"{S} Nf3 d6 d4 cxd4 Qxd4 Nc6 Bb5 Bd7 Bxc6 Bxc6": "6...Bxc6 recaptures with the bishop, which now hits e4 along the long diagonal.",
    f"{S} Nf3 d6 c3 Nf6": "3...Nf6 hits e4 at once. White has no Nc3 to defend it, because c3 took the knight's square.",
    f"{S} Nc3 d6": "2...d6 keeps your options for the Najdorf if White goes Nf3 and d4. Against f4 or g3 set-ups, develop with ...Nc6, ...g6 and ...Bg7.",
    f"{S} c3 Nf6": "2...Nf6 hits e4 at once, so White usually pushes e5 and your knight goes to d5, a fine square in front of White's pawns.",
    f"{S} c3 d5": "2...d5 opens the centre while White's c3 blocks the knight's best square. After exd5 Qxd5, d4 can't kick your queen easily.",
    f"{S} d4 cxd4": "2...cxd4 takes the pawn: it trades your c-pawn for White's centre pawn. If White plays c3, it is the Morra Gambit.",
    f"{S} d4 cxd4 c3 Nf6": "3...Nf6 declines the gambit with a threat: it hits e4, and ...Nxe4 is coming if White plays cxd4 carelessly.",
    f"{S} Bc4 e6": "2...e6 shuts out the c4 bishop: it can no longer aim at f7, and ...d5 next hits it with tempo.",
    f"{S} f4 d5": "2...d5 hits the centre while White's f4 has weakened the king's side. After exd5, ...Nf6 wins the pawn back with quick development.",
    # Sidelines on move 2.
    f"{S} d3 Nc6": "2...Nc6 develops and watches d4. White is setting up quietly, so ...g6 and ...Bg7 put your bishop on the long diagonal.",
    f"{S} b3 Nc6": "2...Nc6 develops and covers d4 and e5, cutting into the diagonal of White's coming b2 bishop.",
    f"{S} Ne2 Nc6": "2...Nc6 develops. White's knight on e2 is waiting to decide between d4 and a closed set-up with g3.",
    f"{S} Qh5 Nf6": "2...Nf6 develops with a threat: it hits the queen, which came out far too early.",
    f"{S} b4 cxb4": "2...cxb4 takes the Wing Gambit pawn. Hit back in the centre with ...d5 next.",
    f"{S} Nf3 d6 Bc4 Nf6": "3...Nf6 develops and hits e4, so White must spend a move guarding it.",
    f"{S} Nc3 d6 f4 g6": "3...g6 against the Grand Prix: your bishop on g7 will rake the long diagonal toward White's queenside, which f4 left thin.",
    f"{S} Nc3 d6 g3 Nc6": "3...Nc6 against the Closed Sicilian: develop, then ...g6 and ...Bg7 to mirror White's set-up.",
    f"{S} Nc3 d6 Nf3 Nf6": "3...Nf6 develops and keeps the Najdorf in reach: after d4 cxd4 Nxd4 a6 you are in it.",
    f"{S} Nc3 d6 Nge2 Nf6": "3...Nf6 develops and hits e4. If White plays d4, take with ...cxd4 and you are in an Open Sicilian.",
    f"{S} Nc3 d6 d4 cxd4": "3...cxd4 trades your wing pawn for White's centre pawn, as in every Open Sicilian.",
    f"{S} c3 Nf6 e5 Nd5": "3...Nd5 puts the knight on a fine central square, where White's pawns can't easily kick it.",
    f"{S} d4 cxd4 Qxd4 Nc6": "3...Nc6 gains time on the White queen, which came out early.",
    f"{S} d4 cxd4 c3 Nf6 e5 Nd5": "4...Nd5 sits in the centre. White has no pawn to kick it, and the gambit pawn is still yours.",
    # The Najdorf's other 6th moves.
    f"{NAJ} Bc4 e6 O-O b5": "7...b5 kicks the bishop off c4 and readies ...Bb7, which hits e4.",
    f"{NAJ} f3 e5 Nb3 Be6": "7...Be6 watches d5. White's plan is Be3, Qd2, O-O-O and g4; yours is ...Nbd7, ...Be7, ...O-O and ...b5.",
    f"{NAJ} f4 e5 Nf3 Nbd7": "7...Nbd7 adds a guard to e5, so White's f4 doesn't win the pawn, and the knight heads for c5 or b6.",
    f"{NAJ} f4 e5 Nb3 Be7": "7...Be7 prepares castling. If White takes on e5, ...dxe5 is fine: your queen and the open d-file are ready.",
    f"{NAJ} g3 e5 Nde2 Be7": "7...Be7 prepares castling. White's bishop goes to g2, so ...b5 and ...Bb7 meet it on the long diagonal.",
    f"{NAJ} g3 e5 Nb3 Be7": "7...Be7 prepares castling, then ...Be6 and ...Nbd7 to guard d5.",
    f"{NAJ} a4 e5 Nf3 Be7": "7...Be7 prepares castling. With White's a4 in, your play comes in the centre with ...Be6 and ...Nbd7.",
    f"{NAJ} a4 e5 Nb3 Be6": "7...Be6 watches d5. Then ...Be7, ...O-O and ...Nbd7.",
}

D = "d4"
QG = f"{D} d5 c4"

QUEENS_GAMBIT = {
    D: "1.d4 takes the centre with a pawn the queen already guards, so it can't be challenged at once.",
    QG: "2.c4 is the Queen's Gambit: it offers a wing pawn for Black's d5 pawn. If Black takes, e4 gives you the whole centre.",
    f"{D} Nf6 c4": "2.c4 grabs space and stops ...d5 from being comfortable. It works against almost every Black set-up.",
    f"{D} e6 c4": "2.c4 grabs space. If Black plays ...Bb4+, block with Bd2 or Nd2 and keep the centre.",
    f"{D} f5 c4": "2.c4 against the Dutch: grab space before Black's kingside build-up, and keep e4 in mind to open the centre.",
    f"{D} d6 c4": "2.c4 keeps the space advantage. If Black heads for ...e5, Nc3 and e4 give you a big centre.",
    f"{D} g6 c4": "2.c4 takes space. Black's bishop on g7 will aim at d4, so Nc3 and e4 build a centre it can't shake.",
    f"{D} c5 d5": "2.d5 gains space instead of trading. Black's c5 pawn now has no d4 to hit, and you keep the extra room.",
    f"{D} Nc6 c4": "2.c4 keeps the space. If 2...e5, 3.d5 kicks the knight away.",
    f"{D} e5 dxe5": "2.dxe5 takes the pawn: the Englund Gambit gives you an extra pawn. Watch for ...Qe7 and ...Qb4+, which forks your king and b2: develop with Nf3 and Nc3 before your bishop leaves c1.",
    # Black accepts or declines on move 2.
    f"{QG} dxc4 Nf3": "3.Nf3 stops ...e5, Black's freeing move. Win the pawn back later with e3 and Bxc4.",
    f"{QG} dxc4 e4": "3.e4 takes the whole centre while Black's pawn sits on c4. Bxc4 wins it back.",
    f"{QG} e6 Nc3": "3.Nc3 adds pressure on d5. Black's e6 pawn has shut in the c8 bishop: that is the price of the solid defence.",
    f"{QG} e6 Nf3": "3.Nf3 develops and keeps your options: Nc3, Bg5 or g3 come next.",
    f"{QG} c6 Nf3": "3.Nf3 against the Slav: develop first. Black's c8 bishop is free, so Nc3 and e3 keep things solid.",
    f"{QG} c6 Nc3": "3.Nc3 adds pressure on d5. If Black takes on c4, a4 and e3 win it back.",
    f"{QG} Nc6 Nf3": "3.Nf3 against the Chigorin: develop and keep d4 guarded. Black's knight blocks the c-pawn.",
    f"{QG} e5 dxe5": "3.dxe5 takes the Albin's pawn. After ...d4 Nf3, Nc6 and the d4 pawn, play g3, Bg2 and Nbd2 to win it in time.",
    # 1...Nf6 systems.
    f"{D} Nf6 c4 e6 Nf3": "3.Nf3 avoids the Nimzo-Indian pin for now and keeps your options: Nc3, g3 or a3 next.",
    f"{D} Nf6 c4 e6 Nc3": "3.Nc3 heads for e4. If Black pins with ...Bb4 (the Nimzo-Indian), Qc2 keeps your pawns whole.",
    f"{D} Nf6 c4 e6 Nc3 Bb4 Qc2": "4.Qc2 guards c3, so ...Bxc3 won't double your pawns, and it backs up e4.",
    f"{D} Nf6 c4 g6 Nc3": "3.Nc3 prepares e4 for a big centre. Against the King's Indian or the Grünfeld, the space is yours to keep.",
    f"{D} Nf6 c4 g6 Nc3 Bg7 e4": "4.e4 builds the big centre. Black's plan is to hit it with ...d6 and ...e5 or ...c5; keep it guarded with Nf3 and Be2.",
    f"{D} Nf6 c4 g6 Nc3 d5 cxd5": "4.cxd5 against the Grünfeld: after ...Nxd5 e4 your centre gains time on the knight.",
    f"{D} Nf6 c4 c5 d5": "3.d5 against the Benoni: grab space and cramp Black's pieces.",
    f"{D} Nf6 c4 e5 dxe5": "3.dxe5 takes the Budapest pawn. Black wins it back with ...Ng4; keep it calm with Nf3 and Bf4.",
    # Main lines after move 2.
    f"{QG} Nc6 Nc3": "3.Nc3 against the Chigorin: develop and add a guard to d5's attackers. If ...dxc4, Nf3 and e4 take the centre.",
    f"{D} e6 c4 f5 g3": "3.g3 against the Dutch: the bishop on g2 will aim down the long diagonal at Black's queenside, where ...f5 has left gaps.",
    f"{D} e6 c4 b6 e4": "3.e4 takes the whole centre while Black spends time on ...b6. Guard e4 with Bd3 and Nc3.",
    f"{D} e6 c4 Bb4+ Bd2": "3.Bd2 blocks the check with a developing move and offers to trade Black's active bishop.",
    f"{D} f5 c4 Nf6 Nc3": "3.Nc3 adds a guard to e4, so e4 to open lines against Black's weakened king can come later.",
    f"{D} d6 c4 e5 Nf3": "3.Nf3 hits e5. If ...e4, Ng5 attacks it again; if ...exd4, Nxd4 gives you a fine centre.",
    f"{D} d6 c4 g6 Nc3": "3.Nc3 prepares e4 for a big centre.",
    f"{D} d6 c4 Nf6 Nc3": "3.Nc3 prepares e4, building a centre Black's pieces can't reach.",
    f"{D} g6 c4 Bg7 Nc3": "3.Nc3 prepares e4. Your pawns on c4, d4 and e4 will blunt the g7 bishop.",
    f"{D} c5 d5 e5 e4": "3.e4 fixes the centre: Black's pawns are stuck on dark squares and your f1 bishop has a free diagonal.",
    f"{D} c5 d5 Nf6 c4": "3.c4 holds the d5 pawn with a pawn: a Benoni where you have more space.",
    f"{D} c5 d5 g6 e4": "3.e4 builds a big centre while Black fianchettoes.",
    f"{D} c5 d5 d6 e4": "3.e4 builds the centre and keeps the space d5 gave you.",
    f"{D} c5 d5 e6 c4": "3.c4 keeps the d5 pawn guarded, so ...exd5 cxd5 leaves you with the space.",
    f"{D} e5 dxe5 Nc6 Nf3": "3.Nf3 guards e5 and develops. It also covers h4, so ...Qh4 tricks don't work.",
    # 1...Nf6 2.c4 e6 3.Nf3.
    f"{D} Nf6 c4 e6 Nf3 d5 Nc3": "4.Nc3 adds a third attacker on d5: a Queen's Gambit Declined with all your pieces coming out.",
    f"{D} Nf6 c4 e6 Nf3 b6 g3": "4.g3 against the Queen's Indian: your bishop on g2 meets Black's on b7 along the long diagonal.",
    f"{D} Nf6 c4 e6 Nf3 Bb4+ Bd2": "4.Bd2 against the Bogo-Indian: block the check and offer to trade Black's bishop.",
    f"{D} Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bg5": "5.Bg5 pins the f6 knight, which guards d5. Then e3 and Rc1 keep building pressure.",
    f"{D} Nf6 c4 e6 Nf3 d5 Nc3 c6 Bg5": "5.Bg5 against the Semi-Slav: pin the knight. If ...dxc4, e4 gives you a big centre for the pawn.",
    f"{D} Nf6 c4 e6 Nf3 d5 Nc3 Bb4 Bg5": "5.Bg5 against the Ragozin: pin the f6 knight back, so Black's pieces get tangled.",
    f"{D} Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2": "5.Bg2 meets Black's b7 bishop on the long diagonal; castle next.",
    f"{D} Nf6 c4 e6 Nf3 b6 g3 Ba6 b3": "5.b3 guards c4 against the a6 bishop without spoiling your pawns.",
    # 1...Nf6 2.c4 g6.
    f"{D} Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3": "5.Nf3 against the King's Indian: develop and guard d4. Then Be2 and castle; Black will hit your centre with ...e5.",
    f"{D} Nf6 c4 g6 Nc3 Bg7 e4 O-O Nf3": "5.Nf3 develops and guards d4. Be2 and castling next: your centre holds while you finish development.",
    f"{D} Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4": "5.e4 kicks the knight and builds a big centre. Black will hit it with ...Nxc3, ...Bg7 and ...c5.",
    # 1...Nf6 2.c4 c5 3.d5.
    f"{D} Nf6 c4 c5 d5 b5 cxb5": "4.cxb5 takes the Benko pawn. Black gets open files on the queenside for it; develop calmly and the pawn is yours.",
    f"{D} Nf6 c4 c5 d5 e6 Nc3": "4.Nc3 guards d5. After ...exd5 cxd5 you have more space and e4 to come.",
    f"{D} Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5": "5.cxd5 recaptures toward the centre: the Modern Benoni. Your pawns outnumber Black's in the centre; Black's outnumber yours on the queenside.",
    f"{D} Nf6 c4 c5 d5 g6 Nc3": "4.Nc3 prepares e4 and keeps d5 guarded.",
    f"{D} Nf6 c4 c5 d5 e5 Nc3": "4.Nc3 against the Czech Benoni: the centre is closed, so plan e4, Bd3, Nge2 and later f4.",
    # 1...d5 2.c4 lines.
    f"{QG} c6 Nf3 Nf6 Nc3": "4.Nc3 adds pressure on d5. If ...dxc4, a4 stops ...b5 and e3 wins the pawn back.",
    f"{QG} c6 Nf3 Nf6 Nc3 dxc4 a4": "5.a4 stops ...b5, so Black can't hold the c4 pawn. e3 and Bxc4 win it back.",
    f"{QG} e6 Nc3 Nf6 cxd5": "4.cxd5 is the Exchange Variation: after ...exd5, play Bg5, e3 and Bd3, and later push b4-b5 at Black's queenside.",
    f"{QG} e6 Nc3 Nf6 cxd5 exd5 Bg5": "5.Bg5 pins the f6 knight. Then e3, Bd3 and Qc2: a simple plan that keeps Black passive.",
    f"{QG} e6 Nc3 c6 e3": "4.e3 against the Semi-Slav move order guards d4 and c4 calmly, so ...dxc4 Bxc4 just develops your bishop.",
    f"{QG} e6 Nc3 Be7 Nf3": "4.Nf3 develops and keeps Bg5 or Bf4 for next move.",
    f"{QG} e6 Nc3 c5 cxd5": "4.cxd5 against the Tarrasch: after ...exd5, Black has an isolated d-pawn to look after for the rest of the game.",
    f"{QG} e6 Nc3 c5 cxd5 exd5 Nf3": "5.Nf3 develops and eyes d4. Next g3 and Bg2 aim a bishop at the isolated d5 pawn.",
    f"{QG} dxc4 Nf3 Nf6 e3": "4.e3 opens the f1 bishop's path to c4, so you win the pawn back next move.",
    f"{QG} dxc4 Nf3 a6 e3": "4.e3 gets ready for Bxc4. If ...b5 to hold the pawn, a4 hits the chain.",
    f"{QG} dxc4 Nf3 Nf6 e3 e6 Bxc4": "5.Bxc4 wins the pawn back with a developing move. Castle next; you have the freer game.",
    f"{QG} e5 dxe5 d4 Nf3": "4.Nf3 develops and guards e5. Then g3, Bg2 and Nbd2 put pressure on Black's d4 pawn.",
    f"{QG} e5 dxe5 d4 Nf3 Nc6 g3": "5.g3 prepares Bg2 down the long diagonal. Keep the extra pawn and finish development.",
}

NOTES: dict[str, dict[str, str]] = {"najdorf": NAJDORF, "queens-gambit": QUEENS_GAMBIT}
