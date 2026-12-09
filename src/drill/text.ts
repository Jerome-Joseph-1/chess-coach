// What the drill says about a card's moves: the right move's reason, and why a wrong one fails.
import type { Deck, DeckCard, DeckMove } from './types';

const sideToMove = (card: DeckCard) => (card.fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** A line of SAN moves from the user's move on, numbered: "3...Bf5 4.exd5 cxd5" or "4.c3 Nf6 5.d4". */
export function numbered(card: DeckCard, sans: string[]): string {
  let n = card.moveNo;
  let white = sideToMove(card) === 'w';
  return sans
    .map((san, i) => {
      const text = white ? `${n}.${san}` : i === 0 ? `${n}...${san}` : san;
      if (!white) n += 1;
      white = !white;
      return text;
    })
    .join(' ');
}

/** The user's move, numbered: "3...dxe4". */
export const moveLabel = (card: DeckCard, san: string) => numbered(card, [san]);

/** The opponent's move that made the position, numbered: "3.Nc3", or "3...Bc5" when the user has White. */
export function theirMove(card: DeckCard): string {
  const last = card.line[card.line.length - 1];
  return sideToMove(card) === 'b' ? `${card.moveNo}.${last}` : `${card.moveNo - 1}...${last}`;
}

/** The opening's variation without the opening's name: "Advance Variation"; the whole name when it has no part. */
export function variationName(card: DeckCard): string | null {
  if (!card.name) return null;
  const at = card.name.indexOf(': ');
  return at >= 0 ? card.name.slice(at + 2) : card.name;
}

/** The card's right moves, the engine's favourite first. */
export function rightMoves(card: DeckCard): DeckMove[] {
  return card.moves.filter((m) => m.grade === 'right').sort((a, b) => a.loss - b.loss);
}

/** The move the drill shows and asks for. */
export const bestMove = (card: DeckCard): DeckMove => rightMoves(card)[0];

export function whyRight(card: DeckCard, move: DeckMove): string {
  return move.note ?? `Stockfish's first choice against ${theirMove(card)}.`;
}

/**
 * Another card of the deck where this move is right: the reply the user has mixed this one up with. A card where
 * it is the move the drill teaches comes first, as that is the one the user has learned.
 */
export function mixedUpWith(deck: Deck, card: DeckCard, san: string): DeckCard | null {
  const others = deck.cards.filter((c) => c !== card);
  return (
    others.find((c) => bestMove(c)?.san === san) ?? others.find((c) => c.moves.some((m) => m.san === san && m.grade === 'right')) ?? null
  );
}

const taughtElsewhere = (deck: Deck, card: DeckCard, san: string) => deck.cards.some((c) => c !== card && bestMove(c)?.san === san);

const pawns = (cp: number) => (cp / 100).toFixed(1);

function lossWords(lost: number): string {
  if (lost >= 9) return 'the queen';
  if (lost >= 5) return 'a rook';
  if (lost >= 3) return 'a piece';
  if (lost >= 2) return 'a piece for a pawn';
  return 'a pawn';
}

/** Why a wrong move fails here: the coach's note when the lines play it, else the engine's line; and which reply it belongs to. */
export function whyWrong(deck: Deck, card: DeckCard, move: DeckMove): string {
  const twin = mixedUpWith(deck, card, move.san);
  if (move.note) return twin ? `It is the move against ${theirMove(twin)}. ${move.note}` : move.note;
  const them = sideToMove(card) === 'w' ? 'Black' : 'White';
  const line = move.line ? numbered(card, move.line) : moveLabel(card, move.san);
  let why: string;
  if (move.mate) why = `allows mate: ${line}.`;
  else if (move.lost) why = `loses ${lossWords(move.lost)}: ${line}.`;
  else if (move.loss >= 150) why = `gives ${them} a big edge: ${line}. Stockfish: ${pawns(move.loss)} pawns worse.`;
  else if (move.loss >= 60) why = `gives ${them} the easier game: ${line}. Stockfish: ${pawns(move.loss)} pawns worse.`;
  else why = `is playable, but weaker here: Stockfish has it ${pawns(move.loss)} pawns worse.`;
  return twin ? `It is the move against ${theirMove(twin)}. Against ${theirMove(card)} it ${why}` : `It ${why}`;
}

/** Up to two moves to warn about when a card is taught: one that is right against another reply, then the most tempting mistake. */
export function movesToAvoid(deck: Deck, card: DeckCard): DeckMove[] {
  const wrong = card.moves.filter((m) => m.grade === 'wrong');
  const twins = wrong
    .filter((m) => mixedUpWith(deck, card, m.san))
    .sort((a, b) => Number(!taughtElsewhere(deck, card, a.san)) - Number(!taughtElsewhere(deck, card, b.san)) || b.loss - a.loss);
  // A trap the coach's lines explain comes first, then a move that drops material, then the mildest clear mistake.
  const tempting = wrong
    .filter((m) => !twins.includes(m) && (m.note || m.loss >= 80))
    .sort((a, b) => Number(!a.note) - Number(!b.note) || Number(!a.lost) - Number(!b.lost) || a.loss - b.loss);
  return [...twins.slice(0, 1), ...tempting].slice(0, 2);
}
