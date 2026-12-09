import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnfinishedGame } from '../content/types';
import { DAY, FakeStorage, moment, noon, openStore, summary } from './testkit';

let storage: FakeStorage;

beforeEach(() => {
  storage = new FakeStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stored data that cannot be trusted', () => {
  it('starts fresh when progress is corrupt or has the wrong shape', async () => {
    storage.data.set('cc.progress.v1', '{oops');
    expect((await openStore()).getLastGame()).toBeNull();
    storage.data.set('cc.progress.v1', JSON.stringify([1, 2, 3]));
    expect((await openStore()).playedGameIds('italian', 1400)).toEqual([]);
    storage.data.set('cc.progress.v1', JSON.stringify({ v: 1, moments: 'many', games: {}, depth: [], days: null }));
    const store = await openStore();
    expect(store.getSetStats('italian', 1400).games).toBe(0);
    expect(store.getDepth('italian', 1400)).toBe(1);
  });

  it('does not read data written by a newer version of the format', async () => {
    storage.data.set('cc.progress.v1', JSON.stringify({ v: 2, games: [{ opening: 'italian', level: 1400, gameId: 'x', at: 1 }] }));
    expect((await openStore()).playedGameIds('italian', 1400)).toEqual([]);
  });

  it('reads data saved without a version as version 1', async () => {
    storage.data.set('cc.progress.v1', JSON.stringify({ games: [{ opening: 'italian', level: 1400, gameId: 'x', at: 1 }] }));
    expect((await openStore()).playedGameIds('italian', 1400)).toEqual(['x']);
  });

  it('keeps the newest 5000 moments', async () => {
    const old = Array.from({ length: 4999 }, (_, i) => moment({ ply: i }));
    storage.data.set('cc.progress.v1', JSON.stringify({ v: 1, moments: old }));
    const store = await openStore();
    for (const ply of [10_000, 10_001, 10_002]) store.recordMoment(moment({ ply, type: 'nothing' }));
    const saved = JSON.parse(storage.data.get('cc.progress.v1')!);
    expect(saved.moments).toHaveLength(5000);
    expect(saved.moments[0].ply).toBe(2);
    expect(saved.moments.at(-1).ply).toBe(10_002);
  });

  it('writes versioned keys', async () => {
    const store = await openStore();
    store.saveSettings(store.getSettings());
    store.recordMoment(moment());
    expect(JSON.parse(storage.data.get('cc.settings.v1')!).v).toBe(1);
    expect(JSON.parse(storage.data.get('cc.progress.v1')!).v).toBe(1);
  });
});

describe('settings and data tools', () => {
  it('keeps settings when progress is reset', async () => {
    const store = await openStore();
    store.saveSettings({ ...store.getSettings(), theme: 'dark', depthOverride: 2 });
    store.recordGame(summary(noon()));
    store.resetProgress();
    expect(store.getSettings()).toMatchObject({ theme: 'dark', depthOverride: 2 });
    expect(store.hasPlayed()).toBe(false);
  });

  it('shows the last game and its bonus after a reload', async () => {
    let store = await openStore();
    store.recordGame(summary(noon(0)));
    store.recordMoment(moment({ at: noon(5) }));
    store.recordGame(summary(noon(5), [moment({ at: noon(5) })], 'italian-1400-0002'));
    store = await openStore();
    expect(store.getLastGame()?.gameId).toBe('italian-1400-0002');
    expect(store.getLastGameBonus()).toBe(true);
  });

  it('lists active days once each, in order', async () => {
    const store = await openStore();
    store.recordMoment(moment({ at: noon(3) }));
    store.recordMoment(moment({ at: noon(3) + DAY / 4 }));
    store.recordMoment(moment({ at: noon(1) }));
    expect([...store.getActiveDays()]).toEqual(['2026-06-02', '2026-06-04']);
  });

  it('does not throw when persistent storage is refused or missing', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        persist: () => {
          throw new Error('no');
        },
      },
    });
    let store = await openStore();
    expect(() => store.recordGame(summary(noon()))).not.toThrow();
    vi.stubGlobal('navigator', {});
    store = await openStore();
    expect(() => store.recordGame(summary(noon()))).not.toThrow();
  });

  it('imports into a store that already has data, replacing it', async () => {
    const source = await openStore();
    source.recordGame(summary(noon(), [], 'italian-1400-0007'));
    const text = source.exportProgress();
    const target = await openStore();
    target.recordGame(summary(noon(), [], 'italian-1400-0001'));
    expect(target.importProgress(text)).toEqual({ ok: true });
    expect(target.playedGameIds('italian', 1400)).toEqual(['italian-1400-0007']);
    expect(JSON.parse(storage.data.get('cc.progress.v1')!).games).toHaveLength(1);
  });

  it('survives an install-hint write failure', async () => {
    storage.failWrites = true;
    const store = await openStore();
    expect(() => store.dismissInstallHint()).not.toThrow();
  });
});

describe('lessons, opening notes and answer flags', () => {
  it('keeps lessons and practice positions across a reload, and skips practised games', async () => {
    const store = await openStore();
    store.recordLearned('italian', 'fork', 10);
    store.recordDrill('italian', 'fork', { key: 'italian-1400/italian-1400-0007:21', correct: true, at: 11 });
    store.recordLessonDone('italian', 'fork', 12);
    const reloaded = await openStore();
    expect(reloaded.getLessons('italian').fork).toEqual({
      learnedAt: 10,
      doneAt: 12,
      drills: [{ key: 'italian-1400/italian-1400-0007:21', correct: true, at: 11 }],
    });
    expect(reloaded.playedGameIds('italian', 1400)).toEqual(['italian-1400-0007']);
    expect(reloaded.playedGameIds('italian', 1700)).toEqual([]);
  });

  it('keeps the page of an unfinished lesson across a reload, and forgets it once the lesson is done', async () => {
    const store = await openStore();
    store.recordLessonPlace('italian', 'fork', { page: 'example' });
    expect((await openStore()).getLessons('italian').fork?.place).toEqual({ page: 'example' });
    const practice = { page: 'practice' as const, since: 20, drills: ['italian-1400/italian-1400-0007:21'] };
    store.recordLessonPlace('italian', 'fork', practice);
    expect((await openStore()).getLessons('italian').fork?.place).toEqual(practice);
    store.recordLessonDone('italian', 'fork', 30);
    expect((await openStore()).getLessons('italian').fork).toEqual({ doneAt: 30, drills: [] });
  });

  it('keeps opening lessons across a reload, beside the tactic lessons', async () => {
    const store = await openStore();
    store.recordLearned('italian', 'italian-slow', 10);
    store.recordDrill('italian', 'italian-slow', { key: 'italian-1400/italian-1400-0002:9', correct: true, at: 11 });
    store.recordLessonDone('italian', 'italian-slow', 12);
    store.recordLessonPlace('caro-kann', 'caro-kann-traps', { page: 'example' });
    store.recordLessonDone('italian', 'fork', 13);
    const reloaded = await openStore();
    expect(reloaded.getLessons('italian')).toEqual({
      'italian-slow': { learnedAt: 10, doneAt: 12, drills: [{ key: 'italian-1400/italian-1400-0002:9', correct: true, at: 11 }] },
      fork: { doneAt: 13, drills: [] },
    });
    expect(reloaded.getLessons('caro-kann')['caro-kann-traps']).toEqual({ drills: [], place: { page: 'example' } });
  });

  it('drops a lesson it does not know', async () => {
    const lessons = { italian: { fork: { drills: [] }, 'italian-gambit': { doneAt: 5, drills: [] } } };
    storage.data.set('cc.progress.v1', JSON.stringify({ v: 1, lessons }));
    expect((await openStore()).getLessons('italian')).toEqual({ fork: { drills: [] } });
  });

  it('drops a lesson page it cannot read', async () => {
    storage.data.set('cc.progress.v1', JSON.stringify({ v: 1, lessons: { italian: { fork: { drills: [], place: { page: 'practice' } } } } }));
    expect((await openStore()).getLessons('italian').fork).toEqual({ drills: [] });
  });

  it('counts how often each opening note was shown', async () => {
    const store = await openStore();
    store.markNoteSeen('two-knights');
    store.markNoteSeen('two-knights');
    expect((await openStore()).noteSeenCount('two-knights')).toBe(2);
    expect((await openStore()).noteSeenCount('giuoco-piano')).toBe(0);
  });

  it('keeps the hint and practice flags of a moment after a reload', async () => {
    const store = await openStore();
    store.recordMoment(moment({ hinted: true }));
    store.recordMoment(moment({ ply: 9, practice: true }));
    const [hinted, practice] = (await openStore()).getMoments();
    expect(hinted.hinted).toBe(true);
    expect(practice.practice).toBe(true);
  });

  it('brings a missed practice position back without counting it as a game, and keeps it across a reload', async () => {
    const store = await openStore();
    const drill = { opening: 'italian' as const, level: 1400 as const, drillSet: 'italian-1400', gameId: 'italian-1400-0007', ply: 21 };
    store.scheduleDrill(drill, false, noon());
    store.scheduleDrill({ ...drill, ply: 23 }, true, noon());
    const reloaded = await openStore();
    expect(reloaded.dueReviews('italian', 1400, noon(1))).toEqual([{ ...drill, type: 'pause', box: 0, due: noon(1) }]);
    expect(reloaded.hasPlayed()).toBe(false);
    expect(reloaded.getSetStats('italian', 1400).games).toBe(0);
    reloaded.scheduleDrill(drill, true, noon(1));
    expect(reloaded.dueReviews('italian', 1400, noon(4))).toMatchObject([{ drillSet: 'italian-1400', box: 1 }]);
  });

  it('drops a practice position apart from the game review of the same position', async () => {
    const store = await openStore();
    store.recordMoment(moment({ ply: 5, outcomes: [{ step: 'spot', correct: false }], stars: 0 }));
    store.scheduleDrill({ opening: 'italian', level: 1400, drillSet: 'italian-1400', gameId: moment().gameId, ply: 5 }, false, noon());
    store.dropReview('italian', 1400, moment().gameId, 5);
    expect(store.dueReviews('italian', 1400, noon(9)).map((r) => r.drillSet)).toEqual(['italian-1400']);
    store.dropDrillReview('italian-1400', moment().gameId, 5);
    expect(store.dueReviews('italian', 1400, noon(9))).toEqual([]);
  });

  it('drops one review and keeps the others', async () => {
    const store = await openStore();
    store.recordMoment(moment({ ply: 5, outcomes: [{ step: 'spot', correct: false }], stars: 0 }));
    store.recordMoment(moment({ ply: 9, outcomes: [{ step: 'spot', correct: false }], stars: 0 }));
    store.dropReview('italian', 1400, moment().gameId, 5);
    const due = (await openStore()).dueReviews('italian', 1400, Number.MAX_SAFE_INTEGER).map((r) => r.ply);
    expect(due).toContain(9);
    expect(due).not.toContain(5);
  });
});

describe('a game left before its end', () => {
  const left = (gameId = 'italian-1400-0001'): UnfinishedGame => ({
    level: 1400,
    gameId,
    ply: 9,
    moments: [
      { ply: 3, type: 'pause' },
      { ply: 23, type: 'nothing' },
    ],
    results: [moment({ ply: 3 })],
    quiet: [3, 4],
    noteStops: 1,
  });

  it('is kept across a reload for its opening and level', async () => {
    const store = await openStore();
    store.saveUnfinishedGame('italian', left());
    const reloaded = await openStore();
    expect(reloaded.getUnfinishedGame('italian', 1400)).toEqual(left());
    expect(reloaded.getUnfinishedGame('italian', 1700)).toBeNull();
    expect(reloaded.getUnfinishedGame('caro-kann', 1400)).toBeNull();
  });

  it('is forgotten once that game is finished, and not when another one is', async () => {
    const store = await openStore();
    store.saveUnfinishedGame('italian', left());
    store.recordGame(summary(noon(), [], 'italian-1400-0002'));
    expect(store.getUnfinishedGame('italian', 1400)).not.toBeNull();
    store.recordGame(summary(noon(), [moment({ ply: 3 })]));
    expect((await openStore()).getUnfinishedGame('italian', 1400)).toBeNull();
  });

  it('is dropped when it cannot be read, and keeps only the parts that can', async () => {
    const saved = (game: unknown) => JSON.stringify({ v: 1, unfinished: { italian: game } });
    storage.data.set('cc.progress.v1', saved({ ...left(), level: 1500 }));
    expect((await openStore()).getUnfinishedGame('italian', 1400)).toBeNull();
    storage.data.set('cc.progress.v1', saved({ ...left(), ply: -1 }));
    expect((await openStore()).getUnfinishedGame('italian', 1400)).toBeNull();
    const messy = { ...left(), moments: [{ ply: 3, type: 'pause' }, { ply: 5, type: 'silent' }], quiet: [3, 'x'], noteStops: 'two' };
    storage.data.set('cc.progress.v1', saved(messy));
    expect((await openStore()).getUnfinishedGame('italian', 1400)).toEqual({ ...left(), moments: [{ ply: 3, type: 'pause' }], quiet: [3], noteStops: 0 });
  });

  it('counts its answers as progress before it is finished, as Today does', async () => {
    const store = await openStore();
    expect(store.hasProgress()).toBe(false);
    store.recordMoment(moment({ ply: 3 }));
    expect(store.hasProgress()).toBe(true);
    expect(store.hasProgress({ opening: 'italian', level: 1400 })).toBe(true);
    expect(store.hasProgress({ opening: 'italian', level: 1700 })).toBe(false);
    expect(store.hasProgress({ opening: 'caro-kann', level: 1400 })).toBe(false);
    expect(store.hasPlayed()).toBe(false);
  });
});

describe('variation decks', () => {
  it('keeps each card taught and when it is due, across a reload', async () => {
    const store = await openStore();
    store.recordDeckCard('caro-kann', 'move-3', 'card-a', { box: 1, due: noon(3) });
    const reloaded = await openStore();
    expect(reloaded.getDeck('caro-kann', 'move-3')).toEqual({ 'card-a': { box: 1, due: noon(3) } });
    expect(reloaded.getDeck('italian', 'move-3')).toEqual({});
  });

  it('drops deck entries that cannot be read', async () => {
    storage.setItem(
      'cc.progress.v1',
      JSON.stringify({ v: 1, decks: { 'caro-kann/move-3': { ok: { box: 2, due: 5 }, bad: { box: 'x' } }, 'not a key': {} } }),
    );
    const store = await openStore();
    expect(store.getDeck('caro-kann', 'move-3')).toEqual({ ok: { box: 2, due: 5 } });
  });
});
