import { describe, expect, it } from 'vitest';
import { bestMove, moveLabel, movesToAvoid, numbered, rightMoves, theirMove, variationName, whyRight, whyWrong } from './text';
import type { Deck, DeckCard, DeckMove } from './types';

const move = (san: string, grade: DeckMove['grade'], extra: Partial<DeckMove> = {}): DeckMove => ({
  uci: `${san}-uci`,
  san,
  grade,
  loss: 0,
  ...extra,
});

// Caro-Kann, Black to move after 1.e4 c6 2.d4 d5 3.Nc3 and after 3.e5.
const nc3: DeckCard = {
  id: 'nc3',
  fen: 'rnbqkbnr/pp2pppp/2p5/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq - 1 3',
  line: ['e4', 'c6', 'd4', 'd5', 'Nc3'],
  name: 'Caro-Kann Defense',
  moveNo: 3,
  lastUci: 'b1c3',
  moves: [
    move('dxe4', 'right', { note: '3...dxe4 gives up the centre on purpose.' }),
    move('g6', 'right', { loss: 40 }),
    move('Bf5', 'wrong', { loss: 120, line: ['Bf5', 'exd5', 'cxd5'], lost: 1 }),
    move('Nh6', 'wrong', { loss: 90, line: ['Nh6', 'Nf3', 'Bg4'] }),
  ],
};
const e5: DeckCard = {
  id: 'e5',
  fen: 'rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
  line: ['e4', 'c6', 'd4', 'd5', 'e5'],
  name: 'Caro-Kann Defense: Advance Variation',
  moveNo: 3,
  lastUci: 'e4e5',
  moves: [move('Bf5', 'right'), move('g6', 'wrong', { loss: 300 }), move('c5', 'good', { loss: 20 })],
};
const deck: Deck = { id: 'move-3', moves: [3], cards: [nc3, e5] };

// Italian, White to move after 3...Bc5.
const white: DeckCard = {
  id: 'w',
  fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
  name: 'Italian Game: Giuoco Piano',
  moveNo: 4,
  lastUci: 'f8c5',
  moves: [move('c3', 'right'), move('Bxf7+', 'wrong', { loss: 250, line: ['Bxf7+', 'Kxf7', 'Ng5+'], lost: 2 })],
};

describe('move labels', () => {
  it('numbers a line from Black\'s move', () => {
    expect(numbered(nc3, ['Bf5', 'exd5', 'cxd5'])).toBe('3...Bf5 4.exd5 cxd5');
  });

  it('numbers a line from White\'s move', () => {
    expect(numbered(white, ['Bxf7+', 'Kxf7', 'Ng5+'])).toBe('4.Bxf7+ Kxf7 5.Ng5+');
  });

  it('names the opponent\'s last move with its number', () => {
    expect(theirMove(nc3)).toBe('3.Nc3');
    expect(theirMove(white)).toBe('3...Bc5');
    expect(moveLabel(nc3, 'dxe4')).toBe('3...dxe4');
  });

  it('keeps the variation\'s own name', () => {
    expect(variationName(e5)).toBe('Advance Variation');
    expect(variationName(nc3)).toBe('Caro-Kann Defense');
  });
});

describe('right moves', () => {
  it('puts the engine\'s favourite first', () => {
    expect(rightMoves(nc3).map((m) => m.san)).toEqual(['dxe4', 'g6']);
    expect(bestMove(nc3).san).toBe('dxe4');
  });

  it('gives the coach\'s note, or names the engine\'s choice', () => {
    expect(whyRight(nc3, bestMove(nc3))).toBe('3...dxe4 gives up the centre on purpose.');
    expect(whyRight(e5, bestMove(e5))).toBe("Stockfish's first choice against 3.e5.");
  });
});

describe('why a move is wrong', () => {
  it('names the reply the move belongs to, and what it loses here', () => {
    expect(whyWrong(deck, nc3, nc3.moves[2])).toBe('It is the move against 3.e5. Against 3.Nc3 it loses a pawn: 3...Bf5 4.exd5 cxd5.');
  });

  it('says how much worse a move is when it loses nothing', () => {
    expect(whyWrong(deck, nc3, nc3.moves[3])).toBe('It gives White the easier game: 3...Nh6 4.Nf3 Bg4. Stockfish: 0.9 pawns worse.');
  });

  it('speaks of a piece for a pawn and of Black from White\'s side', () => {
    const one: Deck = { id: 'move-4', moves: [4], cards: [white] };
    expect(whyWrong(one, white, white.moves[1])).toBe('It loses a piece for a pawn: 4.Bxf7+ Kxf7 5.Ng5+.');
  });

  it('gives the coach\'s note on a trap the lines explain, and warns about that trap first', () => {
    const trap = move('Nxe5', 'wrong', { loss: 196, line: ['Nxe5', 'Qg5', 'Bxf7+'], note: '4.Nxe5 walks into the trap: 4...Qg5! attacks the knight and g2 at once.' });
    const shilling: DeckCard = { ...white, id: 's', moves: [move('Nxd4', 'right'), move('Bxf7+', 'wrong', { loss: 185, lost: 1 }), trap] };
    const one: Deck = { id: 'move-4', moves: [4], cards: [shilling] };
    expect(whyWrong(one, shilling, trap)).toBe(trap.note);
    expect(movesToAvoid(one, shilling).map((m) => m.san)).toEqual(['Nxe5', 'Bxf7+']);
  });

  it('names the move taught against another reply before one only accepted there', () => {
    const giuoco: DeckCard = { ...white, id: 'g', moves: [move('c3', 'right'), move('b4', 'right', { loss: 40 })] };
    const shilling: DeckCard = {
      ...white,
      id: 's',
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'],
      moves: [move('Nxd4', 'right'), move('b4', 'wrong', { loss: 160 }), move('c3', 'wrong', { loss: 72 })],
    };
    const both: Deck = { id: 'move-4', moves: [4], cards: [giuoco, shilling] };
    expect(movesToAvoid(both, shilling)[0].san).toBe('c3');
  });

  it('warns first about the move that belongs to another reply', () => {
    expect(movesToAvoid(deck, nc3).map((m) => m.san)).toEqual(['Bf5', 'Nh6']);
    expect(movesToAvoid(deck, e5).map((m) => m.san)).toEqual(['g6']);
  });
});
