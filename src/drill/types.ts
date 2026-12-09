import type { OpeningId, Side } from '../content/types';

/** How a move stands in a card: the line's move, a move as good though not the line's, or a mistake. */
export type Grade = 'right' | 'good' | 'wrong';

/** One legal move of a card, graded by Stockfish (pipeline/decks.py). */
export interface DeckMove {
  uci: string;
  san: string;
  grade: Grade;
  /** Centipawns behind the engine's best move. */
  loss: number;
  /** The coach's note on a move the lines play: why it is right, why it is second best, or the trap it walks into. */
  note?: string;
  /** A wrong move's punishing line, in SAN, from the move itself. */
  line?: string[];
  /** Material a wrong move loses once the captures are answered, in pawns. */
  lost?: number;
  /** A wrong move that allows mate. */
  mate?: boolean;
}

/** A position where it is the user's move, reached by one of the opponent's replies. */
export interface DeckCard {
  /** The position's EPD: stable across rebuilds of the file. */
  id: string;
  fen: string;
  /** The moves from the start, the opponent's last one included. */
  line: string[];
  /** The opening's name at this position, e.g. "Caro-Kann Defense: Advance Variation". */
  name: string | null;
  /** The move number the user is about to play. */
  moveNo: number;
  /** The opponent's move that made the position, in UCI. */
  lastUci: string;
  /** Every legal move, best first. */
  moves: DeckMove[];
}

/** One move number's cards; small move numbers share the next one's deck. */
export interface Deck {
  /** e.g. "move-3". */
  id: string;
  /** The move numbers in the deck, e.g. [1, 2, 3]. */
  moves: number[];
  cards: DeckCard[];
}

export interface DeckFile {
  opening: OpeningId;
  side: Side;
  /** The engine depth the moves were graded at. */
  depth: number;
  decks: Deck[];
}
