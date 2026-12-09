import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardController } from '../board/types';
import type { Depth, Game, MomentResult, MomentType, SetIndex, Side, StepOutcome, Turn, UnfinishedGame } from '../content/types';
import { fixtureGame, fixtureSet } from './fixtures';
import { chooseMoments } from './pauses';
import { parseUci } from './position';
import { beat } from './pacing';
import { GameSession, RESUME_MS, type SessionDeps } from './session';
import { epd } from '../opening/epd';

vi.mock('./pauses', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pauses')>();
  return { ...actual, chooseMoments: vi.fn(actual.chooseMoments) };
});
const realChooseMoments = (await vi.importActual<typeof import('./pauses')>('./pauses')).chooseMoments;

const GAME_1 = 'italian-1400-0001';
const GAME_2 = 'italian-1400-0002';
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

class FakeBoard implements BoardController {
  chess = new Chess();
  calls: string[] = [];
  lastMove: string | null = null;

  async setPosition(fen: string, animate = false) {
    this.chess = new Chess(fen);
    this.calls.push(`set:${animate}`);
  }
  async playMove(uci: string) {
    this.chess.move(parseUci(uci));
    this.calls.push(`play:${uci}`);
  }
  fen() {
    return this.chess.fen();
  }
  highlight() {}
  clearHighlights() {}
  setLastMove(uci: string | null) {
    this.lastMove = uci;
  }
  enableMoves(_side: Side) {}
  enableSquareTaps() {}
  disableInput() {}
  squareCenter(square: string) {
    return { x: square.charCodeAt(0), y: Number(square[1]) };
  }
  dim() {}
  badge() {}
  clearBadges() {}
  arrow() {}
  clearArrows() {}
  burst() {}
  onMoved() {
    return () => {};
  }
  evalBar() {}
}

function makeGame(id: string, moves: string[], extra: Partial<Game> = {}): Game {
  const base = { ...fixtureGame(GAME_1), ...extra };
  const chess = new Chess();
  base.start.forEach((san) => chess.move(san));
  const turns: Turn[] = [];
  moves.forEach((san, ply) => {
    if (chess.turn() === base.side) {
      turns.push({ ...fixtureGame(GAME_1).turns[0], ply, moveNo: Math.floor(ply / 2) + 4, fen: chess.fen(), grades: {}, refutations: {} });
    }
    chess.move(san);
  });
  return { ...base, id, moves, turns };
}

function setIndexOf(games: Game[], side: Side = 'w'): SetIndex {
  return { ...fixtureSet, side, start: games[0].start, games: games.map((g) => ({ id: g.id, moves: g.moves })) };
}

interface NoteOptions {
  /** A note on the move that reaches the position after this many scripted moves, by ply: its id. */
  notes?: Record<number, string>;
  /** A variation's plan on the position after this many scripted moves, by ply: its id. */
  plans?: Record<number, string>;
  /** How often each note has been seen before this game. */
  seen?: Record<string, number>;
  /** The user asked to stop on every new note. */
  everyNote?: boolean;
}

const NOTE_NAME = 'Two Knights Defence';
const noteText = (id: string) => `The coach explains ${id} here.`;

/** Notes on positions of `game`, and a seen counter that behaves like the store's. */
function fakeNotes(game: Game, { notes = {}, plans = {}, seen = {}, everyNote = false }: NoteOptions) {
  const counts = { ...seen };
  const byPosition = (byPly: Record<number, string>, plan: boolean) =>
    Object.entries(byPly).map(([ply, id]): [string, { id: string; plan: boolean }] => [epd(positionAfter(game, Number(ply))), { id, plan }]);
  const ids = new Map([...byPosition(notes, false), ...byPosition(plans, true)]);
  return {
    noteFor: vi.fn<SessionDeps['noteFor']>((fen) => {
      const found = ids.get(epd(fen));
      return found ? { ...found, name: NOTE_NAME, text: noteText(found.id) } : null;
    }),
    noteSeenCount: vi.fn<SessionDeps['noteSeenCount']>((id) => counts[id] ?? 0),
    markNoteSeen: vi.fn<SessionDeps['markNoteSeen']>((id) => {
      counts[id] = (counts[id] ?? 0) + 1;
    }),
    stopsAtEveryNote: vi.fn(() => everyNote),
  };
}

function startSession(
  options: {
    games?: Game[];
    review?: { gameId: string; ply: number };
    played?: string[];
    depth?: Depth;
    noSet?: boolean;
    firstGame?: boolean;
    /** The game the user left in this set before its end. */
    unfinished?: UnfinishedGame;
  } & NoteOptions = {},
) {
  const games = options.games ?? [fixtureGame(GAME_1), fixtureGame(GAME_2)];
  const board = new FakeBoard();
  const deps = {
    board,
    loadSet: vi.fn(async () => (options.noSet ? null : setIndexOf(games, games[0].side))),
    loadGame: vi.fn(async (_o: string, _l: number, id: string) => structuredClone(games.find((g) => g.id === id)!)),
    getDepth: vi.fn(() => options.depth ?? (1 as Depth)),
    isQuick: vi.fn(() => false),
    playedGameIds: vi.fn(() => options.played ?? []),
    recordMoment: vi.fn<SessionDeps['recordMoment']>(() => ({})),
    recordGame: vi.fn<SessionDeps['recordGame']>(),
    unfinishedGame: vi.fn(() => options.unfinished ?? null),
    saveUnfinishedGame: vi.fn<SessionDeps['saveUnfinishedGame']>(),
    dropReview: vi.fn<SessionDeps['dropReview']>(),
    celebrate: vi.fn(),
    toast: vi.fn(),
    wait: vi.fn<SessionDeps['wait']>(async () => {}),
    random: vi.fn(() => 0.5),
    now: vi.fn(() => 1234),
    isFirstGame: vi.fn(() => options.firstGame ?? false),
    ...fakeNotes(games[0], options),
  };
  const session = new GameSession(games[0].opening, games[0].level, options.review, deps);
  void session.start();
  return { session, board, deps };
}

type Started = ReturnType<typeof startSession>;

/** Moments keyed by ply instead of by turn index. */
function momentsAt(byPly: Record<number, MomentType>) {
  vi.mocked(chooseMoments).mockImplementation((turns) => {
    return new Map(Object.entries(byPly).flatMap(([ply, type]) => {
      const index = turns.findIndex((t) => t.ply === Number(ply));
      return index < 0 ? [] : [[index, type] as [number, MomentType]];
    }));
  });
}

async function waitForPhase(started: Started, kind: string): Promise<void> {
  for (let guard = 0; guard < 100; guard++) {
    await flush();
    if (started.session.getView().phase.kind === kind) return;
  }
  throw new Error(`Never reached phase ${kind}, stuck in ${started.session.getView().phase.kind}`);
}

async function waitForTurn(started: Started, turnIndex: number): Promise<void> {
  for (let guard = 0; guard < 100; guard++) {
    await flush();
    const { phase } = started.session.getView();
    if (phase.kind === 'pause' && phase.turnIndex === turnIndex) return;
  }
  throw new Error(`Never reached the key position at turn ${turnIndex}`);
}

/** Makes every autoplay beat wait for the returned function, which lets the moves in flight finish. */
function gateBeats({ deps }: Started): () => Promise<void> {
  const pending: (() => void)[] = [];
  deps.wait.mockImplementation(() => new Promise<void>((resolve) => pending.push(resolve)));
  return async () => {
    pending.splice(0).forEach((release) => release());
    await flush();
  };
}

/** Starts the game and plays to its first prompted moment. */
async function playToPause(options: Parameters<typeof startSession>[0] = {}): Promise<Started> {
  const started = startSession(options);
  await flush();
  started.session.play();
  await waitForPhase(started, 'pause');
  return started;
}

const movesPlayed = ({ session }: Started) => session.getView().history.length - session.getView().game!.start.length;

const outcomes = (...correct: boolean[]): StepOutcome[] =>
  correct.map((c, i) => ({ step: (['spot', 'find', 'solve', 'hold'] as const)[i], correct: c }));

async function startReady(options: Parameters<typeof startSession>[0] = {}): Promise<Started> {
  const started = startSession(options);
  await flush();
  return started;
}

/** Steps forward `times` moves, one tap each. */
async function stepForward({ session }: Started, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    session.stepForward();
    await flush();
  }
}

async function stepBack({ session }: Started, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    session.stepBack();
    await flush();
  }
}

/** How many scripted moves the board shows. */
const shownPly = ({ session }: Started) => session.getView().shown - session.getView().game!.start.length;

function positionAfter(game: Game, plies: number): string {
  const chess = new Chess();
  [...game.start, ...game.moves.slice(0, plies)].forEach((san) => chess.move(san));
  return chess.fen();
}

/** Lets gated autoplay run until a key position opens. */
async function beatsUntilPause(started: Started, beat: () => Promise<void>): Promise<void> {
  for (let guard = 0; guard < 50 && started.session.getView().phase.kind !== 'pause'; guard++) await beat();
}

/** Answers the open key position and, with the beats gated, stops autoplay `moves` moves later. */
async function answerAndStopAfter(started: Started, beat: () => Promise<void>, resumePly: number, moves: number): Promise<void> {
  started.session.pauseDone({ outcomes: outcomes(true, false), resumePly });
  await flush();
  await beat();
  for (let i = 1; i < moves; i++) await beat();
  started.session.pausePlayback();
  await beat();
}

beforeEach(() => {
  vi.mocked(chooseMoments).mockReset();
  vi.mocked(chooseMoments).mockImplementation(() => new Map());
});

describe('starting a game', () => {
  it('shows the opening position and waits for play', async () => {
    const { session, board, deps } = startSession();
    await flush();
    expect(board.calls).toEqual(['set:false']);
    expect(deps.loadGame).toHaveBeenCalledWith('italian', 1400, GAME_1);
    expect(deps.wait).not.toHaveBeenCalled();
    expect(session.getView().phase).toEqual({ kind: 'ready' });
    expect(session.getView().history).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  });

  it('picks the first unplayed game, else a random one', async () => {
    const first = startSession({ played: [GAME_1] });
    await flush();
    expect(first.deps.loadGame).toHaveBeenCalledWith('italian', 1400, GAME_2);

    const random = startSession({ played: [GAME_1, GAME_2] });
    random.deps.random.mockReturnValue(0.2);
    await flush();
    expect(random.deps.loadGame).toHaveBeenCalledWith('italian', 1400, GAME_1);
  });

  it('reports a set with no games', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const started = startSession({ noSet: true });
    await flush();
    expect(started.session.getView().phase.kind).toBe('error');
    expect(started.board.calls).toEqual([]);
  });

  it('chooses moments for the depth and quick setting, with no silent checks and a seed from the game id', async () => {
    startSession({ depth: 4 });
    await flush();
    const [turns, depth, options] = vi.mocked(chooseMoments).mock.calls[0];
    expect(turns).toHaveLength(fixtureGame(GAME_1).turns.length);
    expect(depth).toBe(4);
    expect(options?.quick).toBe(false);
    expect(options?.silent).toBe(false);
    expect(typeof options?.seed).toBe('number');
  });
});

describe('autoplay', () => {
  it('plays both sides up to the first key position, one beat per move', async () => {
    momentsAt({ 3: 'pause' });
    const { session, board, deps } = await playToPause();
    expect(board.calls).toEqual(['set:false', 'play:g8f6', 'play:d2d4', 'play:f6e4']);
    expect(session.getView().history.slice(-3)).toEqual(['Nf6', 'd4', 'Nxe4']);
    // Three moves before the stop: the beats slow into it.
    expect(deps.wait.mock.calls.map(([ms]) => ms)).toEqual([beat(0, 3), beat(1, 2), beat(2, 1)]);
  });

  it('does not move until the next beat', async () => {
    momentsAt({ 3: 'pause' });
    const started = startSession();
    await flush();
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'playing' });
    expect(movesPlayed(started)).toBe(1);
    await beat();
    expect(movesPlayed(started)).toBe(2);
    await beat();
    await beat();
    expect(started.session.getView().phase.kind).toBe('pause');
  });

  it('plays turns without a moment, or inside a play-out, like any other move', async () => {
    momentsAt({ 1: 'playout', 3: 'playout' });
    const started = startSession();
    await flush();
    started.session.play();
    await flush();
    expect(started.session.getView().phase.kind).toBe('done');
    expect(started.session.getView().history).toHaveLength(5 + fixtureGame(GAME_1).moves.length);
    expect(started.deps.recordMoment).not.toHaveBeenCalled();
  });

  it('keeps the view in step with the board', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause();
    expect(started.session.getView().fen).toBe(started.board.fen());
    expect(started.session.getView().game?.id).toBe(GAME_1);
  });

  it('ignores play while it is already playing', async () => {
    const started = startSession();
    await flush();
    const beat = gateBeats(started);
    started.session.play();
    started.session.play();
    await flush();
    expect(movesPlayed(started)).toBe(1);
    await beat();
    expect(movesPlayed(started)).toBe(2);
  });

  describe('pausing playback', () => {
    it('stops after the move being played and plays on from there', async () => {
      const started = startSession();
      await flush();
      const beat = gateBeats(started);
      started.session.play();
      await flush();
      await beat();
      expect(movesPlayed(started)).toBe(2);

      started.session.pausePlayback();
      expect(started.session.getView().phase).toEqual({ kind: 'ready' });
      await beat();
      await beat();
      expect(movesPlayed(started)).toBe(2);

      started.session.play();
      await flush();
      expect(started.session.getView().phase).toEqual({ kind: 'playing' });
      expect(movesPlayed(started)).toBe(3);
    });

    it('keeps one loop when play is tapped before the last move has finished', async () => {
      const started = startSession();
      await flush();
      const beat = gateBeats(started);
      started.session.play();
      await flush();
      started.session.pausePlayback();
      started.session.play();
      await beat();
      expect(movesPlayed(started)).toBe(2);
      await beat();
      expect(movesPlayed(started)).toBe(3);
    });

    it('opens the key position it stopped on when play is tapped again', async () => {
      momentsAt({ 3: 'pause' });
      const started = startSession();
      await flush();
      const beat = gateBeats(started);
      started.session.play();
      await flush();
      await beat();
      await beat();
      expect(started.session.getView().history.at(-1)).toBe('Nxe4');

      started.session.pausePlayback();
      await beat();
      expect(started.session.getView().phase.kind).toBe('ready');
      started.session.play();
      await flush();
      expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause' });
    });

    it('does nothing when playback is not running', async () => {
      const started = startSession();
      await flush();
      started.session.pausePlayback();
      expect(started.session.getView().phase).toEqual({ kind: 'ready' });
    });
  });
});

describe('a pause', () => {
  it('waits for the pause sheet and records the moment', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ depth: 3 });
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause' });
    const callsAtPause = started.board.calls.length;
    await flush();
    expect(started.board.calls).toHaveLength(callsAtPause);

    started.session.pauseDone({ outcomes: outcomes(true, true, false), resumePly: 3 });
    await flush();
    expect(started.deps.recordMoment).toHaveBeenCalledWith({
      opening: 'italian',
      level: 1400,
      gameId: GAME_1,
      ply: 3,
      moveNo: 5,
      type: 'pause',
      kinds: fixtureGame(GAME_1).turns[1].kinds,
      depth: 3,
      outcomes: outcomes(true, true, false),
      stars: 2,
      at: 1234,
    });
  });

  it('records a move found only with a hint as hinted', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ depth: 3 });
    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 3, hinted: true });
    await flush();
    expect(started.deps.recordMoment).toHaveBeenCalledWith(expect.objectContaining({ ply: 3, hinted: true }));
  });

  it('plays on by itself, starting with the scripted move', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause();
    const beat = gateBeats(started);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'playing' });
    expect(started.deps.wait).toHaveBeenLastCalledWith(RESUME_MS);
    expect(started.board.calls.at(-1)).toBe('play:f6e4');
    await beat();
    expect(started.board.calls.at(-1)).toBe('play:d4e5');
    await beat();
    expect(started.board.calls.at(-1)).toBe('play:d7d6');
    expect(started.session.getView().history.slice(-3)).toEqual(['Nxe4', 'dxe5', 'd6']);
  });

  it('leaves a board that is already in step alone', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause();
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.board.calls.filter((call) => call.startsWith('set'))).toEqual(['set:false']);
  });

  it('catches the model up without animation when the sheet reports a play-out', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ depth: 4 });
    const beat = gateBeats(started);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 6 });
    await flush();
    expect(started.board.calls.at(-1)).toBe('set:false');
    await beat();
    expect(started.board.calls.slice(-2)).toEqual(['set:false', 'play:d6e5']);
    const model = new Chess();
    started.session.getView().history.forEach((san) => model.move(san));
    expect(started.board.fen()).toBe(model.fen());
    expect(started.session.getView().history.slice(-4)).toEqual(['dxe5', 'd6', 'O-O', 'dxe5']);
    await beat();
  });

  it('puts a board that is out of step back on the model position', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause();
    await started.board.playMove('d4e5');
    started.board.calls.length = 0;
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.board.calls.slice(0, 2)).toEqual(['set:false', 'play:d4e5']);
  });

  it('asks a nothing pause as such', async () => {
    momentsAt({ 23: 'nothing' });
    const started = await playToPause();
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 11, type: 'nothing' });
  });

  it('celebrates a level-up when the depth changes', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ depth: 1 });
    started.deps.recordMoment.mockReturnValue({ depthChanged: 2 });
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.deps.celebrate).toHaveBeenCalledWith('levelup');
    expect(started.deps.toast).toHaveBeenCalledWith('New stage unlocked');
    expect(started.session.getView().depth).toBe(2);
  });

  it('fills the progress dots as pauses are found or missed', async () => {
    momentsAt({ 3: 'pause', 7: 'nothing' });
    const started = startSession();
    await flush();
    expect(started.session.getView().dots).toEqual(['todo', 'todo']);
    started.session.play();
    await waitForPhase(started, 'pause');
    expect(started.session.getView().dots).toEqual(['now', 'todo']);

    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 3 });
    await waitForPhase(started, 'pause');
    expect(started.session.getView().dots).toEqual(['bad', 'now']);
    started.session.pauseDone({ outcomes: outcomes(true, true), resumePly: 7 });
    await flush();
    expect(started.session.getView().dots).toEqual(['bad', 'good']);
  });

  it('marks the move of each answered key position by how it went', async () => {
    momentsAt({ 3: 'pause', 7: 'pause', 15: 'pause', 23: 'nothing' });
    const started = await playToPause();
    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 3 });
    await waitForTurn(started, 3);
    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 7, hinted: true });
    await waitForTurn(started, 7);
    started.session.pauseDone({ outcomes: outcomes(true, true), resumePly: 15 });
    await waitForTurn(started, 11);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 23 });
    await flush();
    // Indexes into the moves shown, which start with the five opening moves.
    expect(started.session.getView().marks).toEqual(
      new Map([
        [8, 'missed'],
        [12, 'hinted'],
        [20, 'found'],
        [28, 'quiet'],
      ]),
    );
  });
});

describe('stepping through the moves', () => {
  const game = () => fixtureGame(GAME_1);

  it('steps back one move at a time, sliding the pieces back, down to the start', async () => {
    const started = await startReady();
    await stepForward(started, 3);
    const { session, board } = started;

    await stepBack(started);
    expect(board.calls.at(-1)).toBe('set:true');
    expect(board.fen()).toBe(positionAfter(game(), 2));
    expect(board.lastMove).toBe('d2d4');
    expect(shownPly(started)).toBe(2);
    expect(session.getView().fen).toBe(board.fen());
    expect(session.getView().history).toHaveLength(8);
    expect(session.getView().controls.back).toBe(true);

    await stepBack(started, 2);
    expect(board.fen()).toBe(positionAfter(game(), 0));
    expect(board.lastMove).toBeNull();
    expect(session.getView().controls.back).toBe(false);

    const callsBefore = board.calls.length;
    await stepBack(started);
    expect(board.calls).toHaveLength(callsBefore);
  });

  it('steps forward again through the moves already played, animating each', async () => {
    const started = await startReady();
    await stepForward(started, 3);
    await stepBack(started, 2);

    await stepForward(started);
    expect(started.board.calls.at(-1)).toBe('play:d2d4');
    expect(shownPly(started)).toBe(2);
    expect(started.board.fen()).toBe(positionAfter(game(), 2));
    expect(started.session.getView().history).toHaveLength(8);
  });

  it('plays the next scripted move by hand once the board is back at the live position', async () => {
    const started = await startReady();
    await stepForward(started, 2);
    await stepBack(started);
    await stepForward(started);
    expect(started.session.getView().returning).toBe(false);

    await stepForward(started);
    expect(started.board.calls.at(-1)).toBe('play:f6e4');
    expect(started.session.getView().history.at(-1)).toBe('Nxe4');
    expect(shownPly(started)).toBe(3);
    expect(started.session.getView().phase).toEqual({ kind: 'ready' });
    expect(started.deps.wait).not.toHaveBeenCalled();
  });

  it('opens a key position the next move reaches, then plays on once it is answered', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady();
    await stepForward(started, 3);
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause' });

    const beat = gateBeats(started);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    await beat();
    expect(started.board.calls.at(-1)).toBe('play:d4e5');
    expect(started.session.getView().phase).toEqual({ kind: 'playing' });
    expect(started.session.getView().controls.back).toBe(true);
    await beat();
    expect(started.session.getView().history.at(-1)).toBe('d6');
  });

  it('opens an unanswered key position it is standing on instead of skipping it', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady();
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    await beat();
    await beat();
    started.session.pausePlayback();
    await beat();
    expect(started.session.getView().phase.kind).toBe('ready');

    started.session.stepForward();
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause' });
    expect(started.session.getView().history.at(-1)).toBe('Nxe4');
  });

  it('stops autoplay first when a step is tapped while it runs', async () => {
    const started = await startReady();
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    started.session.stepBack();
    expect(started.session.getView().phase).toEqual({ kind: 'ready' });
    expect(started.session.getView().controls).toEqual({ back: false, forward: false, previousKey: false });

    await beat();
    await beat();
    expect(movesPlayed(started)).toBe(1);
    expect(shownPly(started)).toBe(0);
    expect(started.board.calls.at(-1)).toBe('set:true');
    expect(started.session.getView().controls.forward).toBe(true);
  });

  it('turns the step buttons off while a move is sliding and ignores taps meanwhile', async () => {
    const started = await startReady();
    let finish!: () => void;
    const playMove = started.board.playMove.bind(started.board);
    started.board.playMove = (uci) => new Promise((resolve) => (finish = () => resolve(playMove(uci))));

    started.session.stepForward();
    started.session.stepForward();
    await flush();
    expect(started.session.getView().controls).toEqual({ back: false, forward: false, previousKey: false });
    expect(movesPlayed(started)).toBe(1);

    finish();
    await flush();
    expect(movesPlayed(started)).toBe(1);
    expect(started.session.getView().controls.forward).toBe(true);
  });

  it('plays nothing by hand after dispose', async () => {
    const started = await startReady();
    started.session.dispose();
    started.session.stepForward();
    await flush();
    expect(started.board.calls).toEqual(['set:false']);
  });
});

describe('continuing from an earlier move', () => {
  it('goes back to the live position, then plays on by itself', async () => {
    momentsAt({ 7: 'pause' });
    const started = await startReady();
    await stepForward(started, 3);
    await stepBack(started, 2);
    expect(started.session.getView().returning).toBe(true);

    const beat = gateBeats(started);
    started.session.play();
    await flush();
    expect(started.board.calls.slice(-2)).toEqual(['set:true', 'play:d4e5']);
    expect(shownPly(started)).toBe(4);
    expect(started.session.getView().returning).toBe(false);
    for (let i = 0; i < 4; i++) await beat();
    expect(started.session.getView().phase.kind).toBe('pause');
  });

  it('does not go back to the live position when playback was stopped before it left', async () => {
    const started = await startReady();
    await stepForward(started, 2);
    const beat = gateBeats(started);
    started.session.play();
    started.session.pausePlayback();
    await beat();
    expect(started.board.calls.filter((call) => call === 'set:true')).toHaveLength(0);
  });
});

describe('a key position tried again', () => {
  const FINAL = ['Nf6', 'd4', 'Nxe4', 'dxe5', 'd6', 'O-O'];

  /** Reaches the pause at ply 3, answers it, and stops autoplay with `ahead` more moves played. */
  async function afterFirstAnswer(ahead: number, options: Parameters<typeof startSession>[0] = {}) {
    const started = await startReady(options);
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    await beatsUntilPause(started, beat);
    await answerAndStopAfter(started, beat, 3, ahead);
    return { started, beat };
  }

  it('is not offered before a key position has been answered', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady();
    expect(started.session.getView().controls.previousKey).toBe(false);
    const beat = gateBeats(started);
    started.session.play();
    await beatsUntilPause(started, beat);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    await beat();
    expect(started.session.getView().controls.previousKey).toBe(true);
  });

  it('returns to the latest key position before this point and asks it again', async () => {
    momentsAt({ 3: 'pause' });
    const { started } = await afterFirstAnswer(2);
    expect(started.session.getView().history.at(-1)).toBe('d6');

    started.session.previousKeyPosition();
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause', practice: true });
    expect(started.board.fen()).toBe(positionAfter(fixtureGame(GAME_1), 3));
    expect(started.board.calls.at(-1)).toBe('set:true');
    expect(started.session.getView().controls.previousKey).toBe(false);
  });

  it('records the answer as practice without touching the game, the dots or the summary', async () => {
    momentsAt({ 3: 'pause' });
    const game = makeGame('short', FINAL);
    const { started, beat } = await afterFirstAnswer(2, { games: [game] });
    expect(started.session.getView().dots).toEqual(['bad']);

    started.session.previousKeyPosition();
    await flush();
    started.session.pauseDone({ outcomes: outcomes(true, true), resumePly: 3 });
    await flush();
    expect(started.deps.recordMoment).toHaveBeenLastCalledWith(expect.objectContaining({ ply: 3, review: true, stars: 2 }));
    expect(started.session.getView().dots).toEqual(['bad']);
    expect(started.deps.recordGame).not.toHaveBeenCalled();

    started.session.play();
    await flush();
    for (let i = 0; i < 3; i++) await beat();
    expect(started.session.getView().phase.kind).toBe('done');
    const { moments } = started.deps.recordGame.mock.calls[0][0];
    expect(moments).toHaveLength(1);
    expect(moments[0].review).toBeUndefined();
    expect(started.deps.recordMoment.mock.calls.map(([m]) => m.review)).toEqual([undefined, true]);
  });

  it('puts the board back on the live position afterwards and waits for Continue', async () => {
    momentsAt({ 3: 'pause' });
    const { started } = await afterFirstAnswer(2);
    const live = started.board.fen();
    const waits = started.deps.wait.mock.calls.length;

    started.session.previousKeyPosition();
    await flush();
    started.session.pauseDone({ outcomes: outcomes(true, true), resumePly: 3 });
    await flush();
    const view = started.session.getView();
    expect(view.phase).toEqual({ kind: 'ready' });
    expect(started.board.fen()).toBe(live);
    expect(shownPly(started)).toBe(view.history.length - view.game!.start.length);
    expect(view.returning).toBe(true);
    expect(started.deps.wait).toHaveBeenCalledTimes(waits);

    const movesBefore = movesPlayed(started);
    started.session.play();
    await flush();
    expect(movesPlayed(started)).toBe(movesBefore + 1);
    expect(started.session.getView().returning).toBe(false);
  });

  it('goes to the key position before when it is tapped again from a key position', async () => {
    momentsAt({ 3: 'pause', 7: 'nothing' });
    const started = await startReady();
    const beat = gateBeats(started);
    started.session.play();
    await beatsUntilPause(started, beat);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    await beatsUntilPause(started, beat);
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 3, type: 'nothing' });
    await answerAndStopAfter(started, beat, 7, 1);
    expect(shownPly(started)).toBe(8);

    await stepBack(started);
    expect(shownPly(started)).toBe(7);
    started.session.previousKeyPosition();
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 1, type: 'pause', practice: true });
  });

  it('can be asked again and again', async () => {
    momentsAt({ 3: 'pause' });
    const { started } = await afterFirstAnswer(2);
    for (let i = 0; i < 2; i++) {
      started.session.previousKeyPosition();
      await flush();
      expect(started.session.getView().phase.kind).toBe('pause');
      started.session.pauseDone({ outcomes: outcomes(false), resumePly: 3 });
      await flush();
      expect(started.session.getView().phase).toEqual({ kind: 'ready' });
    }
    expect(started.deps.recordMoment).toHaveBeenCalledTimes(3);
  });

  it('does nothing when there is no earlier key position', async () => {
    const started = await startReady();
    await stepForward(started, 2);
    const callsBefore = started.board.calls.length;
    started.session.previousKeyPosition();
    await flush();
    expect(started.board.calls).toHaveLength(callsBefore);
    expect(started.session.getView().phase.kind).toBe('ready');
  });
});

describe('opening notes', () => {
  const full = (id: string) => ({ name: NOTE_NAME, text: noteText(id) });
  const waits = ({ deps }: Started) => deps.wait.mock.calls.map(([ms]) => ms);

  it('shows the note on the opening position while the game waits for play, and counts it', async () => {
    const started = await startReady({ notes: { 0: 'start' } });
    expect(started.session.getView().note).toEqual(full('start'));
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['start']]);
    expect(started.deps.noteFor).toHaveBeenCalledWith(positionAfter(fixtureGame(GAME_1), 0), 'Bc4');
  });

  it('stops on a new plan autoplay reaches, counts it, and plays on from there with Continue', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady({ plans: { 2: 'two' } });
    const release = gateBeats(started);
    started.session.play();
    await flush();
    expect(started.session.getView().note).toBeNull();
    await release();
    await flush();
    expect(movesPlayed(started)).toBe(2);
    expect(started.session.getView().note).toEqual(full('two'));
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['two']]);
    // The plan's move waits for nothing: autoplay stops and the user reads at their own pace.
    expect(started.session.getView().phase).toEqual({ kind: 'ready' });
    expect(started.session.getView().held).toBe(true);
    expect(waits(started)).toEqual([beat(0, 3)]);

    started.session.play();
    await flush();
    expect(started.session.getView().held).toBe(false);
    await beatsUntilPause(started, release);
    expect(waits(started)).toEqual([beat(0, 3), beat(0, 1)]);
  });

  it('shows a note on a move as autoplay passes it, without stopping or counting it', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady({ notes: { 2: 'two' } });
    const release = gateBeats(started);
    started.session.play();
    await flush();
    await release();
    expect(shownPly(started)).toBe(2);
    expect(started.session.getView().note).toEqual(full('two'));
    expect(started.session.getView().phase.kind).toBe('playing');
    await beatsUntilPause(started, release);
    expect(waits(started)).toEqual([beat(0, 3), beat(1, 2), beat(2, 1)]);
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
  });

  it('stops for at most two new plans in a game', async () => {
    const started = await startReady({ plans: { 1: 'one', 2: 'two', 3: 'three' } });
    const stops: number[] = [];
    started.session.subscribe((view) => {
      if (view.held) stops.push(shownPly(started));
    });
    started.session.play();
    await waitForPhase(started, 'ready');
    started.session.play();
    await waitForPhase(started, 'ready');
    started.session.play();
    await waitForPhase(started, 'done');
    expect([...new Set(stops)]).toEqual([1, 2]);
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['one'], ['two']]);
  });

  it('plays through a plan seen before, still in full while it is new', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady({ plans: { 2: 'two' }, seen: { two: 1 } });
    const release = gateBeats(started);
    started.session.play();
    await flush();
    await release();
    expect(started.session.getView().note).toEqual(full('two'));
    await beatsUntilPause(started, release);
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
  });

  it('stops on every new note when the user asks for it', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady({ notes: { 1: 'one', 2: 'two' }, everyNote: true });
    started.session.play();
    await waitForPhase(started, 'ready');
    expect(shownPly(started)).toBe(1);
    expect(started.session.getView().held).toBe(true);
    started.session.play();
    await flush();
    await waitForPhase(started, 'ready');
    expect(shownPly(started)).toBe(2);
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['one'], ['two']]);
  });

  it('shows only the name once the note has been read twice, without holding the move', async () => {
    momentsAt({ 3: 'pause' });
    const started = await startReady({ plans: { 2: 'two' }, seen: { two: 2 }, everyNote: true });
    const release = gateBeats(started);
    started.session.play();
    await flush();
    await release();
    expect(started.session.getView().note).toEqual({ name: NOTE_NAME, text: null });
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
    await beatsUntilPause(started, release);
    expect(waits(started)).toEqual([beat(0, 3), beat(1, 2), beat(2, 1)]);
  });

  it('shows a note read once before in full a second time', async () => {
    const started = await startReady({ notes: { 0: 'start' }, seen: { start: 1 } });
    expect(started.session.getView().note).toEqual(full('start'));
    expect(started.deps.noteSeenCount('start')).toBe(2);
  });

  it('keeps the question first where a key position opens, and plays on from it at the usual pace', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ notes: { 3: 'three' } });
    expect(started.session.getView().note).toBeNull();
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();

    gateBeats(started);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.session.getView().note).toBeNull();
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
    expect(started.deps.wait).toHaveBeenLastCalledWith(RESUME_MS);
  });

  it('shows no note on the moves a key position played out, even looking back', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause({ notes: { 3: 'three', 5: 'five' }, depth: 4 });
    const release = gateBeats(started);
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 5 });
    await flush();
    expect(started.session.getView().note).toBeNull();
    started.session.pausePlayback();
    await release();
    await stepBack(started, movesPlayed(started) - 3);
    expect(shownPly(started)).toBe(3);
    expect(started.session.getView().note).toBeNull();
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
  });

  it('counts the note of a position the user steps to, once a game', async () => {
    const started = await startReady({ notes: { 1: 'one' } });
    await stepForward(started);
    expect(started.session.getView().note).toEqual(full('one'));
    await stepForward(started);
    expect(started.session.getView().note).toBeNull();
    await stepBack(started);
    expect(started.session.getView().note).toEqual(full('one'));
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['one']]);
  });

  it('counts the note the user pauses on, and keeps it in full when they look back at it', async () => {
    const started = await startReady({ notes: { 1: 'one' }, seen: { one: 1 } });
    const release = gateBeats(started);
    started.session.play();
    await flush();
    started.session.pausePlayback();
    await release();
    expect(shownPly(started)).toBe(1);
    expect(started.deps.noteSeenCount('one')).toBe(2);
    await stepForward(started);
    await stepBack(started);
    expect(shownPly(started)).toBe(1);
    expect(started.session.getView().note).toEqual(full('one'));
    expect(started.deps.markNoteSeen.mock.calls).toEqual([['one']]);
  });

  it('shows no note while a review replays its moves', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 }, notes: { 4: 'four', 5: 'five' } });
    await waitForPhase(started, 'pause');
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();
    expect(started.session.getView().note).toBeNull();
  });
});

describe('the first game', () => {
  it('says how a game works until it starts, in place of the opening note, which is not counted', async () => {
    const started = await startReady({ firstGame: true, notes: { 0: 'start' } });
    expect(started.session.getView()).toMatchObject({ intro: true, note: null });
    expect(started.deps.markNoteSeen).not.toHaveBeenCalled();

    await stepForward(started);
    expect(started.session.getView().intro).toBe(false);
    await stepBack(started);
    expect(started.session.getView()).toMatchObject({ intro: false, note: { text: noteText('start') } });
  });

  it('is never a review', async () => {
    const started = startSession({ firstGame: true, review: { gameId: GAME_1, ply: 3 } });
    const intros: boolean[] = [];
    started.session.subscribe((view) => intros.push(view.intro));
    await waitForPhase(started, 'pause');
    expect(intros).not.toContain(true);
  });
});

describe('the end of a game', () => {
  it('records the summary and waits for Finish after the last move', async () => {
    momentsAt({ 3: 'pause' });
    const game = makeGame('short', ['Nf6', 'd4', 'Nxe4', 'dxe5']);
    const started = await playToPause({ games: [game] });
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.board.calls.at(-1)).toBe('play:d4e5');
    expect(started.deps.recordGame).toHaveBeenCalledTimes(1);
    const summary = started.deps.recordGame.mock.calls[0][0];
    expect(summary).toMatchObject({ opening: 'italian', level: 1400, gameId: 'short', at: 1234 });
    expect(summary.moments).toHaveLength(1);
    expect(started.session.getView().phase).toEqual({ kind: 'done', outcome: expect.stringMatching(/^That is the end of this game\./) });
  });

  it('ends after a game with no key position has played out', async () => {
    const started = startSession({ games: [makeGame('short', ['Nf6', 'd4'])] });
    await flush();
    started.session.play();
    await flush();
    expect(started.deps.recordGame).toHaveBeenCalledWith(expect.objectContaining({ gameId: 'short', moments: [] }));
    expect(started.session.getView().phase.kind).toBe('done');
  });

  it('does not end a game that is only paused', async () => {
    const started = startSession();
    await flush();
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    started.session.pausePlayback();
    await beat();
    expect(started.deps.recordGame).not.toHaveBeenCalled();
    expect(started.session.getView().phase.kind).not.toBe('done');
  });
});

describe('reviewing a moment', () => {
  it('jumps to four plies before, replays them, then pauses with no button', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 } });
    await waitForPhase(started, 'pause');
    const { board, deps, session } = started;
    expect(board.calls).toEqual(['set:false', 'set:false', 'play:d4e5', 'play:d7d6', 'play:e1g1', 'play:d6e5']);
    expect(deps.wait).toHaveBeenCalledTimes(4);
    expect(deps.wait.mock.calls.every(([ms]) => ms === 250)).toBe(true);
    expect(session.getView().phase).toEqual({ kind: 'pause', turnIndex: 3, type: 'pause' });
    expect(session.getView().history.at(-1)).toBe('dxe5');
  });

  it('is busy, not ready to play, while it replays', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 } });
    const beat = gateBeats(started);
    await flush();
    expect(started.session.getView().phase).toEqual({ kind: 'busy' });
    expect(started.session.getView().status).toBe('Replaying the last moves…');
    started.session.play();
    expect(started.session.getView().phase).toEqual({ kind: 'busy' });
    await beat();
    expect(started.board.calls.filter((call) => call.startsWith('play'))).toHaveLength(1);
  });

  it('is a nothing pause when the moment was one', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 23 } });
    await waitForPhase(started, 'pause');
    expect(started.session.getView().phase).toEqual({ kind: 'pause', turnIndex: 11, type: 'nothing' });
  });

  it('ends the review after the pause with a one-moment summary', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 } });
    await waitForPhase(started, 'pause');
    const playsBefore = started.board.calls.length;
    started.session.pauseDone({ outcomes: outcomes(true, true, true), resumePly: 7 });
    await flush();
    expect(started.deps.recordMoment).toHaveBeenCalledWith(expect.objectContaining({ ply: 7, review: true, stars: 3 }));
    // A review is one position of a game already played, not another game.
    expect(started.deps.recordGame).not.toHaveBeenCalled();
    expect(started.session.getView().phase.kind).toBe('done');
    expect(started.board.calls).toHaveLength(playsBefore);
  });

  it('replays from the start when the moment is early in the game', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 3 } });
    await waitForPhase(started, 'pause');
    expect(started.deps.wait).toHaveBeenCalledTimes(3);
  });

  it('drops a review whose ply is no longer a turn instead of failing', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 4 } });
    await waitForPhase(started, 'done');
    expect(started.deps.dropReview).toHaveBeenCalledWith('italian', 1400, GAME_1, 4);
    expect(started.deps.recordGame).not.toHaveBeenCalled();
  });

  it('drops a review of a quiet position that is no longer calm, with the same word', async () => {
    const game = fixtureGame(GAME_1);
    // A win this clear is not a quiet position any more.
    game.turns[11].bestWin = 99;
    const started = startSession({ games: [game, fixtureGame(GAME_2)], review: { gameId: GAME_1, ply: 23 } });
    await waitForPhase(started, 'done');
    expect(started.deps.dropReview).toHaveBeenCalledWith('italian', 1400, GAME_1, 23);
    expect(started.session.getView().phase).toEqual({ kind: 'done', outcome: expect.stringMatching(/^This position is no longer in the course/) });
    expect(started.deps.recordMoment).not.toHaveBeenCalled();
  });

  it('drops a review whose game is no longer in the set', async () => {
    const started = startSession({ review: { gameId: 'italian-1400-9999', ply: 7 } });
    await waitForPhase(started, 'done');
    expect(started.deps.dropReview).toHaveBeenCalledWith('italian', 1400, 'italian-1400-9999', 7);
  });
});

describe('leaving the screen', () => {
  it('stops playing after the move in flight', async () => {
    const started = startSession();
    await flush();
    const beat = gateBeats(started);
    started.session.play();
    await flush();
    started.session.dispose();
    const callsBefore = started.board.calls.length;
    await beat();
    await beat();
    expect(started.board.calls).toHaveLength(callsBefore);
  });

  it('plays nothing when play arrives after dispose', async () => {
    const started = startSession();
    await flush();
    started.session.dispose();
    started.session.play();
    await flush();
    expect(started.board.calls).toEqual(['set:false']);
  });

  it('does not record or resume a pause answered after dispose', async () => {
    momentsAt({ 3: 'pause' });
    const started = await playToPause();
    started.session.dispose();
    const callsBefore = started.board.calls.length;
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 3 });
    await flush();
    expect(started.deps.recordMoment).not.toHaveBeenCalled();
    expect(started.board.calls).toHaveLength(callsBefore);
  });

  it('does not start a review replay after dispose', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 } });
    const beat = gateBeats(started);
    await flush();
    started.session.dispose();
    await beat();
    await beat();
    expect(started.board.calls.filter((call) => call.startsWith('play'))).toHaveLength(0);
  });
});

describe('leaving a game and coming back', () => {
  const answer = (ply: number, correct: boolean[], gameId = GAME_1): MomentResult => ({
    opening: 'italian',
    level: 1400,
    gameId,
    ply,
    moveNo: Math.floor(ply / 2) + 4,
    type: 'pause',
    kinds: ['win'],
    depth: 1,
    outcomes: outcomes(...correct),
    stars: correct.filter(Boolean).length,
    at: 1000,
  });

  /** GAME_2 left at `ply` with key positions at plies 3, 7 and 11, the first one missed. */
  const leftAt = (ply: number, extra: Partial<UnfinishedGame> = {}): UnfinishedGame => ({
    level: 1400,
    gameId: GAME_2,
    ply,
    moments: [
      { ply: 3, type: 'pause' },
      { ply: 7, type: 'pause' },
      { ply: 11, type: 'nothing' },
    ],
    results: [answer(3, [true, false], GAME_2)],
    quiet: [3, 4],
    noteStops: 1,
    ...extra,
  });

  it('keeps the game after each first answer, with its key positions and the answers so far', async () => {
    momentsAt({ 3: 'pause', 7: 'pause', 9: 'playout' });
    const started = await playToPause({ played: [GAME_2] });
    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 5 });
    await flush();
    expect(started.deps.saveUnfinishedGame).toHaveBeenCalledTimes(1);
    expect(started.deps.saveUnfinishedGame).toHaveBeenCalledWith('italian', {
      level: 1400,
      gameId: GAME_1,
      ply: 3,
      moments: [
        { ply: 3, type: 'pause' },
        { ply: 7, type: 'pause' },
      ],
      results: [expect.objectContaining({ ply: 3, outcomes: outcomes(true, false) })],
      quiet: [3, 4, 5],
      noteStops: 0,
    });
  });

  it('keeps the place the user leaves at: the live position and the key position open there', async () => {
    momentsAt({ 3: 'pause', 7: 'pause' });
    const started = await playToPause();
    started.session.pauseDone({ outcomes: outcomes(true, false), resumePly: 3 });
    await waitForTurn(started, 3);
    started.session.dispose();
    expect(started.deps.saveUnfinishedGame).toHaveBeenCalledTimes(2);
    expect(started.deps.saveUnfinishedGame.mock.lastCall![1]).toMatchObject({ gameId: GAME_1, ply: 7, results: [{ ply: 3 }] });
  });

  it('opens a game left at a key position on that key position, with the answers before it kept', async () => {
    const started = startSession({ unfinished: leftAt(7), depth: 5 });
    await waitForPhase(started, 'pause');
    const { session, board, deps } = started;
    expect(deps.loadGame).toHaveBeenCalledWith('italian', 1400, GAME_2);
    // The key positions chosen when the game began, whatever the stage now.
    expect(chooseMoments).not.toHaveBeenCalled();
    expect(session.getView().phase).toEqual({ kind: 'pause', turnIndex: 3, type: 'pause' });
    expect(session.getView().dots).toEqual(['bad', 'now', 'todo']);
    expect(session.getView().marks).toEqual(new Map([[8, 'missed']]));
    expect(session.getView().history).toHaveLength(5 + 7);
    const game = fixtureGame(GAME_2);
    const last = new Chess(positionAfter(game, 6)).move(game.moves[6]);
    expect(board.calls).toEqual(['set:false']);
    expect(board.fen()).toBe(positionAfter(game, 7));
    expect(board.lastMove).toBe(last.from + last.to);
    expect(deps.recordMoment).not.toHaveBeenCalled();
  });

  it('opens a game left between key positions where it was left, and plays on from there with Play', async () => {
    const started = startSession({ unfinished: leftAt(5) });
    await flush();
    const { session, deps } = started;
    expect(session.getView().phase).toEqual({ kind: 'ready' });
    expect(session.getView().history).toHaveLength(5 + 5);
    expect(session.getView().controls.previousKey).toBe(true);
    expect(session.getView().intro).toBe(false);

    session.play();
    await waitForPhase(started, 'pause');
    expect(session.getView().phase).toEqual({ kind: 'pause', turnIndex: 3, type: 'pause' });
    session.pauseDone({ outcomes: outcomes(true, true), resumePly: 7 });
    await waitForTurn(started, 5);
    session.pauseDone({ outcomes: outcomes(true), resumePly: 11 });
    await waitForPhase(started, 'done');
    const { moments } = deps.recordGame.mock.calls[0][0];
    expect(moments.map((m) => m.ply)).toEqual([3, 7, 11]);
    expect(deps.recordMoment).toHaveBeenCalledTimes(2);
  });

  it('starts a new game when the game left is no longer in the set', async () => {
    const started = startSession({ unfinished: leftAt(7, { gameId: 'italian-1400-9999' }) });
    await flush();
    expect(started.deps.loadGame).toHaveBeenCalledWith('italian', 1400, GAME_1);
    expect(chooseMoments).toHaveBeenCalled();
    expect(started.session.getView().history).toHaveLength(5);
  });

  it('keeps nothing of a game left before its first move', async () => {
    const started = await startReady();
    started.session.dispose();
    expect(started.deps.saveUnfinishedGame).not.toHaveBeenCalled();
  });

  it('keeps nothing once the game has ended', async () => {
    const started = startSession({ games: [makeGame('short', ['Nf6', 'd4'])] });
    await flush();
    started.session.play();
    await waitForPhase(started, 'done');
    started.session.dispose();
    expect(started.deps.saveUnfinishedGame).not.toHaveBeenCalled();
  });

  it('never keeps or opens a review as an unfinished game', async () => {
    const started = startSession({ review: { gameId: GAME_1, ply: 7 }, unfinished: leftAt(7) });
    await waitForPhase(started, 'pause');
    expect(started.deps.unfinishedGame).not.toHaveBeenCalled();
    started.session.pauseDone({ outcomes: outcomes(true), resumePly: 7 });
    await flush();
    started.session.dispose();
    expect(started.deps.saveUnfinishedGame).not.toHaveBeenCalled();
  });
});

describe('with the real moment selection', () => {
  it.each([GAME_1, GAME_2])('reaches every key position of %s, pauses on each and finishes the game', async (id) => {
    vi.mocked(chooseMoments).mockImplementation(realChooseMoments);
    const started = startSession({ played: id === GAME_2 ? [GAME_1] : [] });
    await flush();
    const keyPositions = started.session.getView().dots.length;
    expect(keyPositions).toBeGreaterThan(0);

    for (let guard = 0; guard < 50 && started.session.getView().phase.kind !== 'done'; guard++) {
      const { session } = started;
      const { phase, game } = session.getView();
      if (phase.kind === 'ready') session.play();
      if (phase.kind === 'pause') session.pauseDone({ outcomes: outcomes(true), resumePly: game!.turns[phase.turnIndex].ply });
      await flush();
    }

    expect(started.session.getView().phase.kind).toBe('done');
    const { moments } = started.deps.recordGame.mock.calls[0][0];
    expect(moments).toHaveLength(keyPositions);
    expect(moments.every((m) => m.type === 'pause' || m.type === 'nothing')).toBe(true);
    expect(started.session.getView().history).toHaveLength(5 + fixtureGame(id).moves.length);
  });
});
