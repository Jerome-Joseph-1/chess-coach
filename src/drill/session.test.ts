import { describe, expect, it } from 'vitest';
import { DECK_BOXES, NEW_PER_SESSION, answered, dealAgain, dealSession, deckStatus, taught, type DeckRecord } from './session';
import type { Deck, DeckCard } from './types';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

const card = (id: string): DeckCard => ({ id, fen: '', line: [], name: null, moveNo: 3, lastUci: '', moves: [] });
const deckOf = (n: number): Deck => ({ id: 'move-3', moves: [3], cards: Array.from({ length: n }, (_, i) => card(`c${i}`)) });
// Keeps the shuffles in their given order.
const noShuffle = () => 0.999999;

describe('dealSession', () => {
  it('teaches new cards three at a time, each three asked straight after', () => {
    const deals = dealSession(deckOf(6), {}, NOW, noShuffle);
    expect(deals.map((d) => (d.teach ? `T${d.card}` : d.card))).toEqual([
      'Tc0', 'Tc1', 'Tc2', 'c0', 'c1', 'c2',
      'Tc3', 'Tc4', 'Tc5', 'c3', 'c4', 'c5',
    ]);
  });

  it('teaches no more than a session\'s worth of new cards', () => {
    const deals = dealSession(deckOf(30), {}, NOW, noShuffle);
    expect(deals.filter((d) => d.teach)).toHaveLength(NEW_PER_SESSION);
  });

  it('asks due cards between the new ones, and never teaches a card already learned', () => {
    const record: DeckRecord = { c0: { box: 1, due: NOW - DAY }, c1: { box: 0, due: NOW - 2 * DAY } };
    const deals = dealSession(deckOf(5), record, NOW, noShuffle);
    expect(deals.filter((d) => d.teach).map((d) => d.card)).toEqual(['c2', 'c3', 'c4']);
    expect(deals.slice(6, 8).map((d) => d.card)).toEqual(['c1', 'c0']);
  });

  it('tops up a session with learned cards not yet due', () => {
    const record: DeckRecord = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`c${i}`, { box: 2, due: NOW + (i + 1) * DAY }]));
    const deals = dealSession(deckOf(5), record, NOW, noShuffle);
    expect(deals.map((d) => d.card)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
  });
});

describe('dealAgain', () => {
  it('asks a missed card again three cards later', () => {
    const deals = ['a', 'b', 'c', 'd', 'e', 'f'].map((card) => ({ card }));
    expect(dealAgain(deals, 1).map((d) => d.card + (d.again ? '!' : ''))).toEqual(['a', 'b', 'c', 'd', 'e', 'b!', 'f']);
  });

  it('asks it at the end when the session is nearly over', () => {
    const deals = ['a', 'b'].map((card) => ({ card }));
    expect(dealAgain(deals, 1).map((d) => d.card + (d.again ? '!' : ''))).toEqual(['a', 'b', 'b!']);
  });
});

describe('the review ladder', () => {
  it('asks a card taught today again tomorrow', () => {
    expect(taught(NOW)).toEqual({ box: 0, due: NOW + DAY });
  });

  it('moves a right card up a box and a missed one back to the first', () => {
    expect(answered({ box: 1, due: 0 }, true, NOW)).toEqual({ box: 2, due: NOW + DECK_BOXES[2] * DAY });
    expect(answered({ box: 3, due: 0 }, false, NOW)).toEqual({ box: 0, due: NOW + DAY });
    expect(answered({ box: DECK_BOXES.length - 1, due: 0 }, true, NOW).box).toBe(DECK_BOXES.length - 1);
  });
});

describe('deckStatus', () => {
  it('counts the cards learned and those due', () => {
    const record: DeckRecord = { c0: { box: 0, due: NOW - 1 }, c1: { box: 2, due: NOW + DAY } };
    expect(deckStatus(deckOf(4), record, NOW)).toEqual({ total: 4, learned: 2, due: 1 });
  });
});
