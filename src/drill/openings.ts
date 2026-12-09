import type { OpeningId, Side } from '../content/types';
import { OPENING_SHORT } from '../screens/shared/labels';

/** The openings with variation decks: the course openings, and openings learnt from decks alone. */
export type DeckOpeningId = OpeningId | 'najdorf' | 'queens-gambit';

/** Openings learnt from decks alone, listed on the Course tab under the course opening of the same side. */
export const DECK_ONLY: {
  id: Exclude<DeckOpeningId, OpeningId>;
  name: string;
  /** The name the opening switch uses. */
  short: string;
  side: Side;
  with: OpeningId;
  about: string;
}[] = [
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    short: "Queen's Gambit",
    side: 'w',
    with: 'italian',
    about: '1.d4 and 2.c4, against every defence Black picks.',
  },
  {
    id: 'najdorf',
    name: 'Sicilian Najdorf',
    short: 'Najdorf',
    side: 'b',
    with: 'caro-kann',
    about: 'A sharp answer to 1.e4: 1...c5 and 5...a6, against every reply.',
  },
];

export const isDeckOnly = (id: DeckOpeningId): id is Exclude<DeckOpeningId, OpeningId> => DECK_ONLY.some((o) => o.id === id);

export function isDeckOpeningId(value: string): value is DeckOpeningId {
  return value in OPENING_SHORT || DECK_ONLY.some((o) => o.id === value);
}

export function deckOpeningName(id: DeckOpeningId): string {
  return DECK_ONLY.find((o) => o.id === id)?.name ?? OPENING_SHORT[id as OpeningId];
}

/** The deck-only openings shown with a course opening, with the line under their section title. */
export function deckOnlyWith(opening: OpeningId): { id: DeckOpeningId; about: string }[] {
  return DECK_ONLY.filter((o) => o.with === opening);
}
