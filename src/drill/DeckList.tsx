import { getDeck } from '../progress/store';
import { Icon } from '../screens/shared/icons';
import { deckStatus } from './session';
import { bestMove } from './text';
import type { Deck } from './types';
import { deckPath, deckTitle, useDecks } from './useDecks';
import { deckOpeningName, type DeckOpeningId } from './openings';

/** How many different moves answer the deck's replies, e.g. "27 replies, 10 different answers". */
function deckLine(deck: Deck): string {
  const answers = new Set(deck.cards.map((c) => bestMove(c).san)).size;
  const replies = `${deck.cards.length} ${deck.cards.length === 1 ? 'reply' : 'replies'}`;
  return answers > 1 ? `${replies}, ${answers} different answers` : replies;
}

function DeckItem({ opening, deck, index, now }: { opening: DeckOpeningId; deck: Deck; index: number; now: number }) {
  const status = deckStatus(deck, getDeck(opening, deck.id), now);
  return (
    <li class="rise-in" style={{ '--i': index }}>
      <a class="row unit-row" href={`#${deckPath(opening, deck.id)}`}>
        <span class="tile" aria-hidden="true">
          <Icon name="replay" />
        </span>
        <span class="row-main unit-main">
          <span class="row-title">{deckTitle(deck)}</span>
          <span class="row-sub">{deckLine(deck)}</span>
          <span class="unit-status">
            {status.learned === 0 ? (
              <span class="unit-later">New</span>
            ) : (
              <span class="unit-score">
                {status.learned} of {status.total} learned
              </span>
            )}
            {status.due > 0 && <span class="unit-next">{status.due} due</span>}
          </span>
        </span>
        <Icon name="chevron" class="chevron" />
      </a>
    </li>
  );
}

/** The opening's variation decks on the Course tab: one move number each, every reply to it a card. */
export function DeckList({ opening, about }: { opening: DeckOpeningId; about?: string }) {
  const file = useDecks(opening);
  if (!file?.decks.length) return null;
  const now = Date.now();
  return (
    <section class="section-block" aria-labelledby={`decks-title-${opening}`}>
      <div class="section-head">
        <h2 id={`decks-title-${opening}`} class="section-label">
          {deckOpeningName(opening)} variation decks
        </h2>
      </div>
      <p class="course-own">{about ?? 'One move at a time, against every reply.'}</p>
      <ul class="card list">
        {file.decks.map((deck, i) => (
          <DeckItem key={deck.id} opening={opening} deck={deck} index={i} now={now} />
        ))}
      </ul>
    </section>
  );
}
