// Which cards a deck session deals, in what order, and how each answer moves a card along its review ladder.
import type { Deck } from './types';

const DAY_MS = 86_400_000;

/** Days until a card is asked again, by box; right moves it up a box, a miss sends it back to the first. */
export const DECK_BOXES = [1, 3, 7, 21, 60];

/** New cards taught per session, three at a time, each three quizzed straight after. */
export const NEW_PER_SESSION = 9;
const TEACH_CHUNK = 3;
/** A session tops up its quiz cards with cards not yet due, up to this many. */
const QUIZ_FLOOR = 12;
/** A missed card comes back after this many other cards. */
const AGAIN_AFTER = 3;

/** Where a card stands for the user: taught, and when it is next asked. */
export interface CardRecord {
  box: number;
  due: number;
}

export type DeckRecord = Record<string, CardRecord>;

/** One card dealt: taught (shown, then played), or asked; `again` for a card missed earlier this session. */
export interface Deal {
  card: string;
  teach?: boolean;
  again?: boolean;
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A session: cards due first, then new cards three at a time (taught, then asked, shuffled) with a due card or
 * two between each three; topped up with cards not yet due so a short session still drills the deck.
 */
export function dealSession(deck: Deck, record: DeckRecord, now: number, random: () => number = Math.random): Deal[] {
  const ids = shuffle(
    deck.cards.map((c) => c.id),
    random,
  );
  const known = ids.filter((id) => record[id]);
  const due = known.filter((id) => record[id].due <= now).sort((a, b) => record[a].due - record[b].due);
  const fresh = ids.filter((id) => !record[id]).slice(0, NEW_PER_SESSION);
  const deals: Deal[] = [];
  const waiting = due.slice();
  for (let i = 0; i < fresh.length; i += TEACH_CHUNK) {
    const chunk = fresh.slice(i, i + TEACH_CHUNK);
    chunk.forEach((card) => deals.push({ card, teach: true }));
    shuffle(chunk, random).forEach((card) => deals.push({ card }));
    waiting.splice(0, 2).forEach((card) => deals.push({ card }));
  }
  waiting.forEach((card) => deals.push({ card }));
  const asked = new Set(deals.filter((d) => !d.teach).map((d) => d.card));
  const extra = known.filter((id) => !asked.has(id)).sort((a, b) => record[a].due - record[b].due);
  extra.slice(0, Math.max(0, QUIZ_FLOOR - asked.size)).forEach((card) => deals.push({ card }));
  return deals;
}

/** Puts a missed card back a few cards on, to be asked again this session. */
export function dealAgain(deals: Deal[], at: number): Deal[] {
  const next = deals.slice();
  next.splice(Math.min(at + 1 + AGAIN_AFTER, next.length), 0, { card: deals[at].card, again: true });
  return next;
}

/** A card just taught: asked again tomorrow. */
export function taught(now: number): CardRecord {
  return { box: 0, due: now + DECK_BOXES[0] * DAY_MS };
}

/** A card's first answer in a session moves it up its ladder, or back to the start. */
export function answered(current: CardRecord | undefined, right: boolean, now: number): CardRecord {
  const box = right ? Math.min((current?.box ?? -1) + 1, DECK_BOXES.length - 1) : 0;
  return { box, due: now + DECK_BOXES[box] * DAY_MS };
}

export interface DeckStatus {
  total: number;
  /** Cards taught at least once. */
  learned: number;
  /** Learned cards due now. */
  due: number;
}

export function deckStatus(deck: Deck, record: DeckRecord, now: number): DeckStatus {
  const learned = deck.cards.filter((c) => record[c.id]);
  return { total: deck.cards.length, learned: learned.length, due: learned.filter((c) => record[c.id].due <= now).length };
}
