import { useEffect, useState } from 'preact/hooks';
import { loadDecks } from '../content/loader';
import type { Deck, DeckFile } from './types';
import type { DeckOpeningId } from './openings';

// Deck files read this session; a failed read is not kept, so it is tried again next time.
const known = new Map<DeckOpeningId, DeckFile | null>();

async function readDecks(opening: DeckOpeningId): Promise<DeckFile | null> {
  try {
    const file = await loadDecks(opening);
    known.set(opening, file);
    return file;
  } catch {
    return null;
  }
}

/** The opening's variation decks: undefined while they load, null when there are none or they cannot be read. */
export function useDecks(opening: DeckOpeningId): DeckFile | null | undefined {
  const [read, setRead] = useState<{ opening: DeckOpeningId; file: DeckFile | null } | null>(null);
  useEffect(() => {
    if (known.has(opening)) return;
    let current = true;
    void readDecks(opening).then((file) => current && setRead({ opening, file }));
    return () => {
      current = false;
    };
  }, [opening]);
  if (known.has(opening)) return known.get(opening);
  return read?.opening === opening ? read.file : undefined;
}

/** "Move 3", or "Moves 1–3" for a deck that holds several move numbers. */
export function deckTitle(deck: Deck): string {
  const first = deck.moves[0];
  const last = deck.moves[deck.moves.length - 1];
  return first === last ? `Move ${first}` : `Moves ${first}–${last}`;
}

export function deckPath(opening: DeckOpeningId, deck: string): string {
  return `/deck/${opening}/${deck}`;
}
