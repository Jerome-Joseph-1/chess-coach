import { Chess } from 'chess.js';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Board } from '../board/Board';
import { Analysis } from '../engine/Analysis';
import type { BoardController } from '../board/types';
import type { Side } from '../content/types';
import { Notice, Page } from '../course/lesson/Pages';
import { CoachBubble } from '../pause/Coach';
import { CrossFade } from '../pause/CrossFade';
import { DockButton } from '../pause/Dock';
import { boardSize, type BoardSize } from '../pause/fit';
import { Sheet } from '../pause/Sheet';
import { Icon } from '../pause/steps/icons';
import type { CoachTone } from '../pause/prompt';
import { getDeck, getSettings, recordDeckCard } from '../progress/store';
import { navigate } from '../router';
import { MiniBoard } from '../screens/home/MiniBoard';
import { Icon as ScreenIcon } from '../screens/shared/icons';
import { answered, dealAgain, dealSession, taught, type Deal } from './session';
import { bestMove, moveLabel, movesToAvoid, rightMoves, theirMove, variationName, whyRight, whyWrong } from './text';
import type { Deck, DeckCard, DeckMove } from './types';
import { deckTitle, useDecks } from './useDecks';
import '../screens/game.css';
import '../course/lesson/lesson.css';
import { deckOpeningName, type DeckOpeningId } from './openings';

const back = () => navigate('/course');

/** How long a right answer stays before the next card, unless Next is pressed first. */
const NEXT_MS = 1100;
const QUICK_NEXT_MS = 600;
// How long after a card is set up its "Show me" appears: longer than a double tap.
const SHOW_ME_DELAY_MS = 500;

type Answer =
  | { kind: 'learned' | 'right' | 'good' | 'wrong' | 'nudge'; move: DeckMove }
  | { kind: 'shown' };

export interface DeckScreenProps {
  opening: DeckOpeningId;
  deck: string;
}

/** A variation deck: one move number, a card per reply. New cards are taught, then every card is asked. */
export function DeckScreen({ opening, deck: deckId }: DeckScreenProps) {
  const file = useDecks(opening);
  const [round, setRound] = useState(0);
  const deck = file?.decks.find((d) => d.id === deckId);
  if (file === undefined) return <Frame title={deckOpeningName(opening)} sub="" mode="ask" busy />;
  if (!file || !deck) {
    return (
      <Frame title={deckOpeningName(opening)} sub="" mode="intro">
        <Notice text="This deck could not be loaded. Check your connection, then try again." action={{ label: 'Back to the course', onClick: back }} />
      </Frame>
    );
  }
  return <DeckRun key={round} opening={opening} deck={deck} side={file.side} onAgain={() => setRound(round + 1)} />;
}

interface FrameProps {
  title: string;
  sub: string;
  mode: string;
  /** The board's size; by mode unless given, as on the lesson screen. */
  size?: BoardSize;
  busy?: boolean;
  children?: ComponentChildren;
}

/** The lesson's frame: the nav bar over the board and the coach, sized by mode as on the game screen. */
function Frame({ title, sub, mode, size, busy = false, children }: FrameProps) {
  return (
    <main class="game lesson" data-mode={mode} data-size={size ?? boardSize(mode)}>
      <header class="game-top">
        <button class="game-back" type="button" aria-label="Back" onClick={back}>
          <Icon name="chevron-left" />
        </button>
        <div class="game-heading">
          <h1 class="game-title">{title}</h1>
          <p class="game-sub">
            <CrossFade value={sub}>{sub}</CrossFade>
          </p>
        </div>
        <span class="game-top-end" aria-hidden="true" />
      </header>
      {busy ? <section class="lesson-page" aria-busy="true" /> : children}
    </main>
  );
}

/** The position before the opponent's last move, so the board can play that move in. */
function before(card: DeckCard): string {
  const chess = new Chess();
  card.line.slice(0, -1).forEach((san) => chess.move(san));
  return chess.fen();
}

interface Results {
  /** Each card's first answer this session: right or good counts. */
  first: Record<string, boolean>;
  /** Cards taught this session. */
  taught: string[];
  /** Cards missed this session, in order. */
  missed: string[];
}

interface DeckRunProps {
  opening: DeckOpeningId;
  deck: Deck;
  side: Side;
  onAgain: () => void;
}

function DeckRun({ opening, deck, side, onAgain }: DeckRunProps) {
  const cards = useMemo(() => new Map(deck.cards.map((c) => [c.id, c])), [deck]);
  const [deals, setDeals] = useState<Deal[]>(() => dealSession(deck, getDeck(opening, deck.id), Date.now()));
  const [at, setAt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [board, setBoard] = useState<BoardController | null>(null);
  const [results, setResults] = useState<Results>({ first: {}, taught: [], missed: [] });
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const panel = useRef<HTMLDivElement>(null);
  // The square the last answer's tick sits on, taken off when the next card is set up.
  const badged = useRef<string | null>(null);
  // The card whose "Show me" may be pressed: only once its position is in and a moment has passed, so a second tap
  // meant for the last card's Next can't land on it.
  const [showable, setShowable] = useState(-1);
  const showTimer = useRef<ReturnType<typeof setTimeout>>();
  // The position the engine is looking at, while the user analyses; the card waits meanwhile.
  const [analysing, setAnalysing] = useState<string | null>(null);
  const answered$ = useRef<Answer | null>(null);
  answered$.current = answer;
  const done = at >= deals.length;
  const deal = deals[at];
  const card = deal ? cards.get(deal.card)! : null;

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(showTimer.current);
    },
    [],
  );

  function tick(square: string) {
    board?.badge(square, 'good');
    badged.current = square;
  }

  function next() {
    clearTimeout(timer.current);
    setAnswer(null);
    setAt(at + 1);
  }

  function later() {
    clearTimeout(timer.current);
    timer.current = setTimeout(next, getSettings().quick ? QUICK_NEXT_MS : NEXT_MS);
  }

  // A card's first answer this session moves it along its ladder; a card taught today just comes back tomorrow.
  function score(c: DeckCard, right: boolean) {
    if (deal.again || c.id in results.first) return;
    const now = Date.now();
    const record = results.taught.includes(c.id) ? taught(now) : answered(getDeck(opening, deck.id)[c.id], right, now);
    if (!results.taught.includes(c.id) || !right) recordDeckCard(opening, deck.id, c.id, record);
    setResults((r) => ({ ...r, first: { ...r.first, [c.id]: right } }));
  }

  function miss(c: DeckCard) {
    setDeals((d) => dealAgain(d, at));
    setResults((r) => ({ ...r, missed: r.missed.includes(c.id) ? r.missed : [...r.missed, c.id] }));
  }

  function analyse() {
    if (!board) return;
    clearTimeout(timer.current);
    setAnalysing(board.fen());
  }

  function showMe() {
    if (!board || !card) return;
    board.disableInput();
    const best = bestMove(card);
    board.arrow(best.uci.slice(0, 2), best.uci.slice(2, 4), 'best');
    score(card, false);
    miss(card);
    setAnswer({ kind: 'shown' });
  }

  // Each card: the opponent's move plays in, then the board takes the user's move.
  useEffect(() => {
    if (!board || !card || analysing) return;
    // Back from the engine after answering: the board is as it was; the best move's arrow comes back where it was shown.
    const shown = answered$.current;
    if (shown && shown.kind !== 'nudge') {
      if (shown.kind !== 'right' && shown.kind !== 'learned') {
        const best = bestMove(card);
        board.arrow(best.uci.slice(0, 2), best.uci.slice(2, 4), 'best');
      }
      return;
    }
    let current = true;
    const onMove = (uci: string): boolean => {
      const move = card.moves.find((m) => m.uci === uci);
      if (!move) return false;
      const to = uci.slice(2, 4);
      if (deal.teach) {
        if (move.grade !== 'right') {
          setAnswer({ kind: 'nudge', move });
          return false;
        }
        board.disableInput();
        board.clearArrows();
        tick(to);
        recordDeckCard(opening, deck.id, card.id, taught(Date.now()));
        setResults((r) => ({ ...r, taught: [...r.taught, card.id] }));
        setAnswer({ kind: 'learned', move });
        return true;
      }
      board.disableInput();
      score(card, move.grade !== 'wrong');
      if (move.grade === 'right') {
        tick(to);
        board.burst(to);
        setAnswer({ kind: 'right', move });
        later();
        return true;
      }
      const best = bestMove(card);
      board.arrow(best.uci.slice(0, 2), best.uci.slice(2, 4), 'best');
      if (move.grade === 'good') {
        setAnswer({ kind: 'good', move });
        return true;
      }
      board.highlight([uci.slice(0, 2), to], 'bad');
      miss(card);
      setAnswer({ kind: 'wrong', move });
      return false;
    };
    const setUp = async () => {
      board.clearArrows();
      board.clearHighlights();
      // Every tick goes, not only the last one: the board starts each card clean.
      board.clearBadges();
      badged.current = null;
      await board.setPosition(before(card), false);
      if (!current) return;
      await board.playMove(card.lastUci);
      if (!current) return;
      if (deal.teach) {
        const best = bestMove(card);
        board.arrow(best.uci.slice(0, 2), best.uci.slice(2, 4), 'best');
      }
      board.enableMoves(side, onMove);
      clearTimeout(showTimer.current);
      showTimer.current = setTimeout(() => current && setShowable(at), SHOW_ME_DELAY_MS);
    };
    void setUp();
    return () => {
      current = false;
      board.disableInput();
    };
  }, [board, at, card?.id, analysing === null]);

  useEffect(() => {
    if (answer?.kind === 'learned') later();
  }, [answer]);

  const deckName = `${deckOpeningName(opening)}: ${deckTitle(deck)}`;
  if (done) {
    return (
      <Frame title={deckName} sub="Done" mode="summary">
        <Summary opening={opening} deck={deck} side={side} results={results} cards={cards} onAgain={onAgain} />
      </Frame>
    );
  }

  const asks = deals.filter((d) => !d.teach && !d.again);
  const asked = deals.slice(0, at + 1).filter((d) => !d.teach && !d.again).length;
  const sub = deal.teach ? 'New variation' : deal.again ? 'Once more' : `${asked} of ${asks.length}`;
  const mode = analysing ? 'analysis' : answer || deal.teach ? 'answer' : 'ask';
  return (
    <Frame title={deckName} sub={sub} mode={mode} size="compact">
      <div class="game-board">
        <Board fen={before(card!)} orientation={side} onReady={setBoard} />
      </div>
      <section class="game-slot">
        {analysing && board ? (
          <div class="pause-sheet" role="region" aria-label="Analysis">
            <Analysis
              board={board}
              fen={analysing}
              userSide={side}
              docked
              single
              closeLabel="Back to the card"
              onClose={() => setAnalysing(null)}
            />
          </div>
        ) : (
          <Sheet
            label="Coach"
            innerRef={panel}
            stage={`${at}:${answer?.kind ?? (deal.teach ? 'teach' : 'ask')}`}
            fitStage="deck"
            footer={
              <Footer
                answer={answer}
                teach={!!deal.teach}
                showable={showable === at}
                onNext={next}
                onShow={showMe}
                onAnalyse={analyse}
              />
            }
          >
            <Coach deck={deck} card={card!} teach={!!deal.teach} answer={answer} />
          </Sheet>
        )}
      </section>
    </Frame>
  );
}

interface FooterProps {
  answer: Answer | null;
  teach: boolean;
  /** False until the card's position is in, so a tap meant for the last Next never lands on what replaces it. */
  showable: boolean;
  onNext: () => void;
  onShow: () => void;
  onAnalyse: () => void;
}

/** Next once answered; before that "Show me" on a card being asked, the engine on a card being taught. */
function Footer({ answer, teach, showable, onNext, onShow, onAnalyse }: FooterProps) {
  const engineButton = <DockButton look="quiet" icon="search" label="Analyse" onClick={onAnalyse} />;
  if (answer && answer.kind !== 'nudge') {
    return (
      <div class="dock-row">
        {engineButton}
        <DockButton look="primary" wide nudge={answer.kind !== 'right'} label="Next" onClick={onNext} />
      </div>
    );
  }
  if (!showable) return null;
  if (teach) return engineButton;
  return <DockButton look="secondary" wide label="Show me" onClick={onShow} />;
}

/** What not to play, and why: the move right against another reply first. */
function Avoid({ deck, card }: { deck: Deck; card: DeckCard }) {
  return (
    <>
      {movesToAvoid(deck, card).map((m, i) => (
        <p key={m.uci} class="coach-body coach-note rise-in" style={{ '--i': 3 + i }}>
          Not {moveLabel(card, m.san)}. {whyWrong(deck, card, m)}
        </p>
      ))}
    </>
  );
}

function AlsoGood({ card }: { card: DeckCard }) {
  const others = rightMoves(card).slice(1);
  if (!others.length) return null;
  return (
    <p class="coach-body coach-note rise-in" style={{ '--i': 5 }}>
      Also good: {others.map((m) => moveLabel(card, m.san)).join(', ')}.
    </p>
  );
}

function Coach({ deck, card, teach, answer }: { deck: Deck; card: DeckCard; teach: boolean; answer: Answer | null }) {
  const best = bestMove(card);
  const bestLabel = moveLabel(card, best.san);
  const against = theirMove(card);
  const say = (tone: CoachTone, eyebrow: string, title: string, body: string, children?: ComponentChildren) => (
    <CoachBubble tone={tone} eyebrow={eyebrow} result={tone !== 'neutral' && tone !== 'hint'} title={title} body={body} live>
      {children}
    </CoachBubble>
  );
  if (teach && (!answer || answer.kind === 'nudge')) {
    return say(
      'hint',
      'New variation',
      `Against ${against}: ${bestLabel}`,
      whyRight(card, best),
      <>
        <Avoid deck={deck} card={card} />
        <AlsoGood card={card} />
        <p class="lesson-ask rise-in" style={{ '--i': 6 }}>
          {answer ? `Not that one: play ${bestLabel}, the arrow's move.` : `Play ${bestLabel} on the board.`}
        </p>
      </>,
    );
  }
  if (!answer) return say('neutral', variationName(card) ?? 'Your move', `They played ${against}`, 'Find your move.');
  switch (answer.kind) {
    case 'learned':
      return say('success', 'Learned', bestLabel, 'It comes back in a moment, then tomorrow.');
    case 'right':
      return say('success', 'Right', moveLabel(card, answer.move.san), whyRight(card, answer.move));
    case 'good':
      return say(
        'hint',
        'Good, but not our line',
        `Our move: ${bestLabel}`,
        answer.move.note ? `${answer.move.note} ${whyRight(card, best)}` : whyRight(card, best),
      );
    case 'wrong':
      return say(
        'error',
        'Not this one',
        `${moveLabel(card, answer.move.san)}?`,
        whyWrong(deck, card, answer.move),
        <p class="coach-body coach-note rise-in" style={{ '--i': 3 }}>
          Play {bestLabel}. {whyRight(card, best)}
        </p>,
      );
    case 'shown':
      return say('hint', 'Here it is', `Against ${against}: ${bestLabel}`, whyRight(card, best), <Avoid deck={deck} card={card} />);
    default:
      return null;
  }
}

interface SummaryProps {
  opening: DeckOpeningId;
  deck: Deck;
  side: Side;
  results: Results;
  cards: Map<string, DeckCard>;
  onAgain: () => void;
}

/** How the session went, the variations to review, and another round while the deck has cards new or due. */
function Summary({ opening, deck, side, results, cards, onAgain }: SummaryProps) {
  const answers = Object.values(results.first);
  const right = answers.filter(Boolean).length;
  const more = dealSession(deck, getDeck(opening, deck.id), Date.now()).length > 0;
  return (
    <Page
      label="Deck done"
      action={{ label: 'Continue', onClick: back }}
      secondary={more ? { label: 'Another round', onClick: onAgain } : undefined}
    >
      <div class="lesson-hero rise-in">
        <span class="tile lesson-icon tile--right" aria-hidden="true">
          <ScreenIcon name="check" size={28} />
        </span>
        <p class="eyebrow">Deck done</p>
        <h2 class="lesson-score">
          {right} of {answers.length}
        </h2>
        <p class="lesson-intro">
          Variations you found on the first try.
          {results.taught.length > 0 && ` You learned ${results.taught.length} new ones; they come back tomorrow.`}
        </p>
      </div>
      {results.missed.length > 0 && (
        <section class="lesson-missed rise-in" style={{ '--i': 1 }} aria-labelledby="deck-missed-title">
          <h3 id="deck-missed-title" class="eyebrow">
            To review
          </h3>
          <ul>
            {results.missed.map((id) => {
              const card = cards.get(id)!;
              return (
                <li key={id}>
                  <MiniBoard moves={card.line} side={side} />
                  <span>
                    {theirMove(card)} {moveLabel(card, bestMove(card).san)}
                  </span>
                </li>
              );
            })}
          </ul>
          <p>{results.missed.length === 1 ? 'It comes' : 'They come'} back tomorrow.</p>
        </section>
      )}
    </Page>
  );
}
